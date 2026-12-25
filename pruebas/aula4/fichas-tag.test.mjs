import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../../functions/aulas/tag/api/[[path]].js';

test('Fichas 2, 3 y 4: finalizan 10/20/40/60 con menos de 50 subpeticiones, sin claves previas ni duplicados al reintentar', async () => {
  const original = globalThis.fetch;
  const banco = Array.from({length:1305}, (_,i)=>({id:'TAG-Q'+i,ref:i,tema_id:1+(i%35),tema:'Tema '+(1+i%35),estado:'APROBADA',pregunta:'Pregunta sintética '+i,a:'A',b:'B',c:'C',d:'D',correcta:'A',origen:'OFICIAL_DEFINITIVA'}));
  const tables = { aula4_banco_preguntas:banco, aula4_test_sesion:[], aula4_test_intento:[], aula4_progreso_pregunta:[], aula4_explicaciones_f1:banco.map(q=>({pregunta_uid:q.id,explicacion:'Explicación sintética',referencia_normativa:'Norma sintética',url_oficial:'https://www.boe.es/buscar/act.php?id=BOE-A-2015-10565',estado:'VALIDADA'})),aula4_marcada:[] };
  let requests=0;
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  globalThis.fetch=async (input,init={})=>{
    if(++requests>50)throw Error('Presupuesto de 50 subpeticiones superado');
    const url=new URL(input), p=url.searchParams;
    if(url.pathname==='/auth/v1/logout'){assert.equal(p.get('scope'),'local');return new Response(null,{status:204});}
    if(url.pathname==='/auth/v1/user')return json({id:init.headers.Authorization.slice(7)});
    const name=url.pathname.split('/').pop();
    if(name==='aula4_autorizacion')return json([{estado:p.get('user_id')==='eq.solo-aula2'?'SUSPENDIDA':'ACTIVA'}]);
    if(name==='aula4_consumir_limite')return json([{permitido:true,reintentar_en:0}]);
    const rows=tables[name];assert.ok(rows, name);
    const matches=(row,key)=>{
      const value=p.get(key);
      if(!value)return true;
      if(value.startsWith('eq.'))return String(row[key])===value.slice(3);
      if(value.startsWith('in.'))return value.slice(4,-1).split(',').map(x=>x.replaceAll('"','')).includes(String(row[key]));
      return true;
    };
    let filtered=rows.filter(row=>['id','user_id','sesion_id','estado','pregunta_uid','ultimo_resultado','resultado'].every(k=>matches(row,k)));
    if(name==='aula4_test_intento'&&p.has('sesion.estado')){
      assert.match(p.get('select'),/aula4_intento_owner_fk!inner/);
      filtered=filtered.flatMap(row=>{
        const sesion=tables.aula4_test_sesion.find(s=>s.id===row.sesion_id&&s.user_id===row.user_id&&s.estado===p.get('sesion.estado').slice(3));
        return sesion?[{...row,sesion:{estado:sesion.estado}}]:[];
      });
    }
    if(init.method==='GET'){
      const offset=Number(p.get('offset')||0);return json(filtered.slice(offset,offset+Number(p.get('limit')||1000)));
    }
    const body=JSON.parse(init.body||'{}');
    if(init.method==='PATCH'){filtered.forEach(r=>Object.assign(r,body));return json(filtered);}
    if(init.method==='POST'){
      const out=[];
      for(const row of Array.isArray(body)?body:[body]){
        const keys=name==='aula4_test_intento'?['sesion_id','pregunta_uid']:name==='aula4_progreso_pregunta'?['user_id','pregunta_uid']:[];
        const old=keys.length && rows.find(r=>keys.every(k=>r[k]===row[k]));
        if(old){if(!init.headers.Prefer?.includes('ignore-duplicates'))Object.assign(old,row);out.push(old);}
        else{const record={id:name+'-'+rows.length,...row};rows.push(record);out.push(record);}
      }
      return json(out,201);
    }
    throw Error('unexpected '+init.method);
  };
  const call=async(path,body,user='admin-demo')=>{
    requests=0;
    const resp=await onRequest({request:new Request('https://qa.invalid/aulas/tag/api'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+user,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env:{AULA4_ENABLED:'1',SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake'}});
    return {status:resp.status,body:await resp.json(),requests};
  };
  try{
    assert.equal((await call('/catalogo',undefined,'solo-aula2')).status,403);
    assert.equal((await call('/auth/logout',{})).body.cerrado,true);
    assert.equal((await call('/aula/te-explicamos?tema=35',undefined,'solo-aula2')).status,403);
    assert.equal((await call('/aula/normativa?tema=35',undefined,'solo-aula2')).status,403);
    assert.equal((await call('/catalogo')).body.temas.length,35);
    assert.ok((await call('/aula/te-explicamos?tema=35')).body.items.length>0);
    assert.deepEqual((await call('/aula/normativa?tema=35')).body.referencias,['Norma sintética']);
    assert.equal((await call('/aula/normativa?tema=35')).body.normas[0].urlOficial,'https://www.boe.es/buscar/act.php?id=BOE-A-2015-10565');
    assert.ok((await call('/aula/te-explicamos?tema=35')).body.items.every(x=>x.urlOficial.startsWith('https://www.boe.es/')));
    for(const cantidad of [10,20,40,60]){
      const start=await call('/aula/test',{modo:'test',modoCorreccion:'EXAMEN',cantidad,evitarRepetidas:false});
      assert.equal(start.status,200);
      const s=start.body.sesion;
      assert.equal(s.preguntas.length,cantidad);
      assert.ok(s.preguntas.every(q=>!('respuesta' in q)));
      const route='/aula/test/'+s.id+'/finalizar';
      const respuestas=Object.fromEntries(s.preguntas.slice(0,2).map((q,i)=>[q.id,i]));
      assert.equal((await call(route,{respuestas},'otro-usuario')).status,404);
      const fin=await call(route,{respuestas});
      assert.equal(fin.status,200);
      assert.ok(fin.requests<15, 'subpeticiones: '+fin.requests);
      assert.equal(fin.body.resultado.aciertos,1);
      assert.equal(fin.body.resultado.fallos,1);
      assert.equal(fin.body.resultado.blancos,cantidad-2);
      assert.equal(fin.body.resultado.preguntas.length,cantidad);
      const expected=structuredClone(tables.aula4_progreso_pregunta);
      const retry=await call(route,{respuestas});
      assert.equal(retry.status,200);
      assert.deepEqual(retry.body.resultado,fin.body.resultado);
      assert.deepEqual(tables.aula4_progreso_pregunta,expected);
      assert.equal(tables.aula4_test_intento.filter(i=>i.sesion_id===s.id).length,cantidad);
      console.log(cantidad+' preguntas: '+fin.requests+' subpeticiones');
    }
    // Ficha 3: solo el borrador guardado por el servidor cuenta, no respuestas
    // añadidas en la petición final. Repetir cierre no duplica progreso.
    for(const cantidad of [20,40,50]){
      const start=await call('/aula/test',{modo:'simulacro',cantidad,duracionMinutos:cantidad});
      const s=start.body.sesion;
      assert.equal(s.preguntas.length,cantidad);
      assert.ok(Date.parse(s.expiraAt)>Date.now());
      assert.ok(s.preguntas.every(q=>!('respuesta' in q)));
      const route='/aula/test/'+s.id;
      assert.equal((await call(route+'/guardar',{preguntaId:s.preguntas[0].id,opcion:0})).body.guardado,true);
      const fin=await call(route+'/finalizar',{respuestas:Object.fromEntries(s.preguntas.map(q=>[q.id,0]))});
      assert.equal(fin.status,200);
      assert.equal(fin.body.resultado.aciertos,1);
      assert.equal(fin.body.resultado.puntosTAG,1);
      assert.equal(fin.body.resultado.blancos,cantidad-1);
      assert.ok(fin.requests<15);
      console.log('Simulacro '+cantidad+' preguntas: '+fin.requests+' subpeticiones');
    }
    // Ficha 4: el cliente recibe opciones de texto y la corrección guiada
    // conserva el intento registrado antes de finalizar el repaso.
    const pendientes=(await call('/aula/errores')).body.errores;
    assert.ok(pendientes.length);
    const ids=pendientes.slice(0,20).map(q=>q.id);
    const start=await call('/aula/test',{modo:'repaso_errores',modoCorreccion:'GUIADO',cantidad:ids.length,ids});
    const s=start.body.sesion;
    assert.equal(s.preguntas.length,ids.length);
    assert.ok(s.preguntas.every(q=>q.opciones.every(o=>typeof o==='string')));
    const route='/aula/test/'+s.id;
    const resp=await call(route+'/responder',{idPregunta:s.preguntas[0].id,opcion:'A'});
    assert.equal(resp.body.resultado.esCorrecta,true);
    assert.equal(resp.body.resultado.letraCorrecta,'A');
    const fin=await call(route+'/finalizar',{});
    assert.equal(fin.status,200);assert.equal(fin.body.resultado.aciertos,1);
    assert.equal(fin.body.resultado.blancos,ids.length-1);
    assert.ok(fin.requests<15);
    assert.ok(!(await call('/aula/errores')).body.errores.some(q=>q.id===s.preguntas[0].id));
    console.log('Repaso '+ids.length+' preguntas: '+fin.requests+' subpeticiones');
    // Detalle educativo: solo un fallo de una sesión terminada de esa cuenta.
    const fallo=tables.aula4_test_intento.find(i=>i.resultado==='ERROR');
    tables.aula4_explicaciones_f1=tables.aula4_explicaciones_f1.filter(x=>x.pregunta_uid!==fallo.pregunta_uid);
    tables.aula4_explicaciones_f1.push({pregunta_uid:fallo.pregunta_uid,explicacion:'Explicación sintética validada',referencia_normativa:'Artículo de prueba',url_oficial:'https://example.invalid/norma',estado:'VALIDADA'});
    const detalleRuta='/aula/errores/'+encodeURIComponent(fallo.pregunta_uid);
    const detalle=await call(detalleRuta);
    assert.equal(detalle.status,200);
    assert.equal(detalle.body.detalle.respuestaAnterior.letra,'B');
    assert.equal(detalle.body.detalle.respuestaCorrecta.letra,'A');
    assert.equal(detalle.body.detalle.explicacion,'Explicación sintética validada');
    assert.equal(detalle.body.detalle.referenciaNormativa,'Artículo de prueba');
    assert.equal(detalle.body.detalle.urlOficial,''); // fuente no oficial bloqueada
    assert.equal((await call(detalleRuta,undefined,'otro-usuario')).status,404);
    const blanco=tables.aula4_test_intento.find(i=>i.resultado==='BLANCO'&&i.pregunta_uid!==fallo.pregunta_uid);
    tables.aula4_explicaciones_f1=tables.aula4_explicaciones_f1.filter(x=>x.pregunta_uid!==blanco.pregunta_uid);
    tables.aula4_explicaciones_f1.push({pregunta_uid:blanco.pregunta_uid,explicacion:'Borrador no publicado',estado:'PENDIENTE'});
    const detBlanco=await call('/aula/errores/'+blanco.pregunta_uid);
    assert.equal(detBlanco.status,200);
    assert.equal(detBlanco.body.detalle.respuestaAnterior,null);
    assert.equal(detBlanco.body.detalle.explicacion,'');
    const nueva=banco.find(q=>!tables.aula4_test_intento.some(i=>i.pregunta_uid===q.id));
    tables.aula4_test_sesion.push({id:'solo-activa',user_id:'admin-demo',estado:'EN_CURSO'});
    tables.aula4_test_intento.push({sesion_id:'solo-activa',pregunta_uid:nueva.id,user_id:'admin-demo',respuesta:'B',resultado:'ERROR'});
    assert.equal((await call('/aula/errores/'+nueva.id)).status,404);
    console.log('Detalle F4: corrección validada, blancos, aislamiento y bloqueo de sesión activa OK');

  }finally{globalThis.fetch=original;}
});
