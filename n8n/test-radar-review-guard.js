'use strict';
const assert=require('node:assert/strict');
const {parseCallback,titleKind,kind,decisionPatch,validateDecision,confirmPublication,noticeCategory,formatNotice,uniqueNotices}=require('./radar-review-guard');
const ID='REV-RADAR-78C58DFE';
const F='https://www.bopcadiz.es/anuncio.pdf';
const row={revision_id:ID,decision:'ACEPTAR',titulo:'Modificacion de la bolsa de empleo temporal',
  organismo:'Agencia publica',dedupe_key:'BOJA-7975bfc3',fecha_oficial:'2026-12-02',url_oficial:F};
const opts={officialVerified:true,scopeVerified:true};
const events={...row,clasificacion_verificada:'CAMBIO_IMPORTANTE',convocatoria_id:'OPO-2026-UNICA',evento_id:'EVT-OPO-2026-UNICA-ABC',
  evento_dedupe_key:'EVT-OPO-2026-UNICA-ABC',tipo_evento:'correccion_bases'};
const fresh={...row,clasificacion_verificada:'NUEVA',fecha_inicio_plazo:'2026-12-01',
  fecha_fin_plazo:'2026-12-06'};
const freshOpts={...opts,remuneratedPublicJob:true,accessType:'LIBRE',
  requirementsVerified:true,applicantsVerified:true};
const check=(name,fn)=>{fn();console.log('OK '+name);};
check('ACEPTAR registrado no equivale a publicación',()=>{
  let result=validateDecision(row,opts);
  assert.equal(result.canPublish,false);
  assert.equal(result.nextState,'APROBADA_PENDIENTE_VALIDACION');
  assert.match(result.issues.join(' '),/vincular|identificar/i);
});
check('Una lista o corrección se vincula a la madre, sin nueva ficha',()=>{
  let result=validateDecision({...events,convocatoria_id:''},opts);
  assert.equal(result.canPublish,false);
  assert.match(result.issues.join(' '),/convocatoria original/i);
  assert.equal(validateDecision(events,opts).canPublish,true);
});
check('Nueva oportunidad exige empleo público, requisitos y plazo',()=>{
  assert.equal(validateDecision(fresh,opts).canPublish,false);
  assert.equal(validateDecision(fresh,freshOpts).canPublish,true);
  assert.equal(validateDecision({...fresh,fecha_fin_plazo:''},freshOpts).canPublish,false);
});
check('Error del BOE y llamamiento no se publican como convocatorias nuevas',()=>{
  assert.equal(titleKind({titulo:'No se pudo consultar la fuente',tipo_evento:'ERROR_FUENTE'}),'ERROR_FUENTE');
  assert.equal(formatNotice({titulo:'No se pudo consultar la fuente',tipo_evento:'ERROR_FUENTE'}),null);
  assert.equal(noticeCategory({titulo:'Se convoca a llamamiento en bolsa'},opts),'SOLO_INTEGRANTES_BOLSA');
  assert.equal(validateDecision({...fresh,titulo:'Se convoca a llamamiento en bolsa',clasificacion_verificada:''},freshOpts).canPublish,false);
});
check('Estados avanzados y anulaciones se clasifican como cambios',()=>{
  assert.equal(titleKind({titulo:'Anulación de bases de 1 plaza'}),'CAMBIO_IMPORTANTE');
  assert.equal(titleKind({titulo:'Listado definitivo de admitidos y excluidos'}),'HITO');
  assert.equal(titleKind({titulo:'Modificación de normas de bolsa de empleo'}),'CAMBIO_IMPORTANTE');
});
check('Callback mantiene revision_id exacto y exige formato conocido',()=>{
  const q={callback_query:{data:'ACEPTAR|'+ID,id:'abc123',message:{message_id:43,chat:{id:99}}}};
  assert.deepEqual(parseCallback(q),{accion:'ACEPTAR',revision_id:ID,callback_query_id:'abc123',
    telegram_message_id:43,chat_id:99});
  assert.equal(parseCallback({callback_query:{data:'ACEPTAR|rev-radar-78c58dfe',id:'b'}}),null);
  assert.equal(parseCallback({message:{text:'ACEPTAR|'+ID}}),null);
});
check('Ningún supuesto envío confirma publicación sin relectura y URL visible',()=>{
  let ack={id:'EVT-OPO-2026-UNICA-ABC',evento_dedupe_key:'EVT-OPO-2026-UNICA-ABC',
    published:true,readback:true,urlVisible:true};
  assert.equal(confirmPublication(events,ack),true);
  assert.equal(confirmPublication(events,{...ack,readback:false}),false);
  assert.equal(confirmPublication(events,{...ack,id:'OPO-2026-OTRA'}),false);
  assert.equal(confirmPublication(events,{...ack,urlVisible:false}),false);
});
check('Aviso de plazo abierto informa claramente y no inventa detalles',()=>{
  const msg=formatNotice(fresh,{officialVerified:true,openToNewApplicants:true,
    deadlineVerified:true,requirementsText:'Cumplir las bases'});
  assert.match(msg,/INSCRIPCIÓN ABIERTA/);
  assert.match(msg,/2026-12-06/);
  assert.match(msg,/Documento oficial/);
  assert.doesNotMatch(msg,/plazas inventadas/i);
});

check('No se repiten avisos del mismo anuncio aunque tengan revision_id diferente',()=>{
  const copied={...events,revision_id:'REV-RADAR-OTRO'};
  const error={titulo:'No se pudo consultar la fuente',tipo_evento:'ERROR_FUENTE',dedupe_key:'ERR-BOE'};
  const output=uniqueNotices([events,copied,error]);
  assert.equal(output.length,1);
  assert.equal(output[0].revision_id,ID);
});

check('ACEPTAR actualiza SOLO la misma fila y nunca afirma publicación',()=>{
  const existing={revision_id:ID,decision:'',estado_revision:'Pendiente de validar'};
  const callback={accion:'ACEPTAR',revision_id:ID,callback_query_id:'telegram-123'};
  const update=decisionPatch(existing,callback,'2026-12-02T07:16:51Z');
  assert.equal(update.ok,true);
  assert.equal(update.patch.revision_id,ID);
  assert.equal(update.patch.decision,'ACEPTAR');
  assert.equal(update.patch.publicado,false);
  assert.match(update.notice,/todavía NO está publicada/);
  assert.equal(decisionPatch({...existing,decision:'ACEPTAR'},callback,'2026-12-02T07:16:51Z').idempotent,true);
  assert.equal(decisionPatch(existing,{...callback,revision_id:'REV-RADAR-OTRA'},'2026-12-02T07:16:51Z').ok,false);
  assert.equal(decisionPatch({...existing,decision:'RECHAZAR'},callback,'2026-12-02T07:16:51Z').ok,false);
  assert.equal(decisionPatch({...existing,publicado:true},callback,'2026-12-02T07:16:51Z').ok,false);
  assert.equal(decisionPatch({...existing,publicado:'TRUE'},callback,'2026-12-02T07:16:51Z').ok,false);
});
