import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../../functions/aulas/subalterno/api/[[path]].js';

test('Fichas 2, 3 y 4: finalizan 10/20/40/60 con menos de 50 subpeticiones, sin claves previas ni duplicados al reintentar', async () => {
  const original = globalThis.fetch;
  const banco = Array.from({length:1150}, (_,i)=>({id:'Q'+i,ref:i,tema_id:1,tema:'Tema 1',pregunta:'Pregunta sintética '+i,a:'A',b:'B',c:'C',d:i%2?'D':'',correcta:'A',origen:'OFICIAL'}));
  const tables = { aula2_banco_preguntas:banco, aula2_test_sesion:[], aula2_test_intento:[], aula2_progreso_pregunta:[], aula2_explicaciones_f1:[] };
  let requests=0;
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  globalThis.fetch=async (input,init={})=>{
    if(++requests>50)throw Error('Presupuesto de 50 subpeticiones superado');
    const url=new URL(input), p=url.searchParams;
    if(url.pathname==='/auth/v1/user')return json({id:init.headers.Authorization.slice(7)});
    const name=url.pathname.split('/').pop();
    if(name==='aula2_autorizacion')return json([{estado:'ACTIVA'}]);
    const rows=tables[name];assert.ok(rows, name);
    const matches=(row,key)=>{
      const value=p.get(key);
      if(!value)return true;
      if(value.startsWith('eq.'))return String(row[key])===value.slice(3);
      if(value.startsWith('in.'))return value.slice(4,-1).split(',').map(x=>x.replaceAll('"','')).includes(String(row[key]));
      return true;
    };
    const filtered=rows.filter(row=>['id','user_id','sesion_id','estado','pregunta_uid','ultimo_resultado'].every(k=>matches(row,k)));
    if(init.method==='GET'){
      const offset=Number(p.get('offset')||0);return json(filtered.slice(offset,offset+Number(p.get('limit')||1000)));
    }
    const body=JSON.parse(init.body||'{}');
    if(init.method==='PATCH'){filtered.forEach(r=>Object.assign(r,body));return json(filtered);}
    if(init.method==='POST'){
      const out=[];
      for(const row of Array.isArray(body)?body:[body]){
        const keys=name==='aula2_test_intento'?['sesion_id','pregunta_uid']:name==='aula2_progreso_pregunta'?['user_id','pregunta_uid']:[];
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
    const resp=await onRequest({request:new Request('https://qa.invalid/aulas/subalterno/api'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+user,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env:{SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake'}});
    return {status:resp.status,body:await resp.json(),requests};
  };
  try{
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
      const expected=structuredClone(tables.aula2_progreso_pregunta);
      const retry=await call(route,{respuestas});
      assert.equal(retry.status,200);
      assert.deepEqual(retry.body.resultado,fin.body.resultado);
      assert.deepEqual(tables.aula2_progreso_pregunta,expected);
      assert.equal(tables.aula2_test_intento.filter(i=>i.sesion_id===s.id).length,cantidad);
      console.log(cantidad+' preguntas: '+fin.requests+' subpeticiones');
    }
    // Ficha 3: solo el borrador guardado por el servidor cuenta, no respuestas
    // añadidas en la petición final. Repetir cierre no duplica progreso.
    for(const cantidad of [20,40,60]){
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
  }finally{globalThis.fetch=original;}
});
