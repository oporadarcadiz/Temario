'use strict';
// Reglas compartidas para el productor Telegram y el procesador de decisiones.
// No publica ni escribe por sí mismo: exige validación y acuse antes de afirmar éxito.
const ACTIONS=new Set(['ACEPTAR','RECHAZAR','CORREGIR']);
const OFFICIAL_DATE=/^\d{4}-\d{2}-\d{2}$/;
const REVIEW_ID=/^REV-RADAR-[A-Z0-9-]+$/;
const REASONS={
  OFFICIAL_LINK:'Falta el enlace oficial verificado',
  SOURCE:'Falta comprobar el documento oficial',
  KIND:'Falta identificar si es convocatoria, cambio o llamamiento',
  PARENT:'Falta vincular el aviso a la convocatoria original',
  DATE:'Falta verificar la fecha oficial',
  SCOPE:'No está acreditado el destino o el ámbito accesible desde Cádiz',
  REQUIREMENTS:'Faltan requisitos o titulación comprobados',
  DEADLINE:'Falta confirmar quién puede inscribirse y el plazo',
  PUBLIC:'No se ha comprobado que sea empleo público remunerado y de acceso libre',
  DEDUPE:'Falta la clave estable para evitar duplicados'
};
function string(value){return String(value??'').trim();}
function iso(value){if(!OFFICIAL_DATE.test(string(value)))return false;const d=new Date(value+'T12:00:00Z');return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===value;}
function url(value){
  const v=string(value);
  if(!/^https:\/\/[^\s/?#@]+(?:[/?#]|$)/i.test(v))return false;
  if(typeof URL==='function'){
    try{const u=new URL(v);return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}
  }
  return /^https:\/\/[a-z\d.-]+\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(v);
}
function titleKind(input={}){
  const t=string(input.titulo||input.title).toLowerCase();
  if(input.error||input.tipo_evento==='ERROR_FUENTE'||/no se pudo consultar la fuente|http 40[0-9]|error de fuente/.test(t))return 'ERROR_FUENTE';
  if(/anulaci[oó]n|bases anuladas|sin efectos|suspensi[oó]n/.test(t))return 'CAMBIO_IMPORTANTE';
  if(/listado? (definitiv|provisional)|personas admitidas|lista de admitid|fecha de examen|plantilla de respuestas|resultados publicados|nombramiento|resoluci[oó]n final/.test(t))return 'HITO';
  if(/llamamiento/.test(t))return 'LLAMAMIENTO_BOLSA';
  if(/modificaci[oó]n|modifica la resoluci[oó]n|correcci[oó]n|rectificaci[oó]n|ampliaci[oó]n del plazo/.test(t))return 'CAMBIO_IMPORTANTE';
  if(/convocatoria|plaza|apertura|oferta de empleo|inscripci[oó]n/.test(t))return 'NUEVA_POR_VERIFICAR';
  return 'PENDIENTE';
}
function kind(row={}){
  const explicit=string(row.clase_aviso||row.clasificacion_verificada);
  return ['NUEVA','HITO','CAMBIO_IMPORTANTE','LLAMAMIENTO_BOLSA','ERROR_FUENTE','EXCLUIDA'].includes(explicit)?explicit:titleKind(row);
}
function parseCallback(update){
  const q=update?.callback_query;
  const data=string(q?.data);
  // Mantener los revision_id EXACTOS, nunca pasarlos a mayúscula/minúscula.
  const match=data.match(/^(ACEPTAR|RECHAZAR|CORREGIR)[:|](REV-RADAR-[A-Z0-9-]+)$/);
  if(!match||!ACTIONS.has(match[1])||!REVIEW_ID.test(match[2])||!string(q?.id))return null;
  return {accion:match[1],revision_id:match[2],callback_query_id:string(q.id),telegram_message_id:q.message?.message_id??null,chat_id:q.message?.chat?.id??null};
}
function decisionPatch(existing,callback,at){
  // Pasar a actualizar la fila YA encontrada por revision_id; nunca añadir una fila.
  const id=string(callback?.revision_id);
  if(!existing||string(existing.revision_id)!==id||!REVIEW_ID.test(id))
    return {ok:false,reason:'La revisión no existe o no coincide exactamente',patch:null};
  const action=string(callback?.accion);
  if(!ACTIONS.has(action)||!string(callback?.callback_query_id))
    return {ok:false,reason:'Pulsación inválida',patch:null};
  if(existing.publicado===true||string(existing.publicado).toUpperCase()==='TRUE')return {ok:false,reason:'Este registro ya está publicado: no alterar su estado',patch:null};
  const previous=string(existing.decision);
  if(previous===action)return {ok:true,idempotent:true,patch:null,notice:'Decisión ya registrada. La publicación se comprueba por separado.'};
  if(previous&&previous!==action)
    return {ok:false,reason:'La ficha tiene otra decisión; requiere corrección explícita',patch:null};
  if(!at||Number.isNaN(Date.parse(at)))return {ok:false,reason:'Fecha de decisión inválida',patch:null};
  const state=action==='ACEPTAR'?'Aprobada — pendiente de verificar datos y publicación':action==='RECHAZAR'?'Rechazada':'Pendiente de corregir';
  return {ok:true,idempotent:false,patch:{
    revision_id:id,decision:action,estado_revision:state,aprobacion:action==='ACEPTAR'?'Aprobada':action==='RECHAZAR'?'Rechazada':'Pendiente',
    fecha_decision:at,callback_query_id:string(callback.callback_query_id),publicado:false
  },notice:action==='ACEPTAR'?'Aprobación registrada. Validando datos y publicación; todavía NO está publicada.':action==='RECHAZAR'?'Rechazo registrado. No se publicará.':'Pendiente de corrección. No se publicará.'};
}
function validateDecision(row={},opts={}){
  const issues=[],revision_id=string(row.revision_id);
  const action=string(row.decision||row.aprobacion).toUpperCase();
  const classification=kind(row);
  if(!REVIEW_ID.test(revision_id))issues.push('ID de revisión inválido o ausente');
  if(action!=='ACEPTAR')return {revision_id,classification,canPublish:false,issues:['La ficha no está aprobada para publicación']};
  if(classification==='ERROR_FUENTE'||classification==='EXCLUIDA'||classification==='LLAMAMIENTO_BOLSA'){
    return {revision_id,classification,canPublish:false,issues:['No es una convocatoria abierta publicable para nuevas personas']};
  }
  if(classification==='PENDIENTE'||classification==='NUEVA_POR_VERIFICAR')issues.push(REASONS.KIND);
  if(opts.officialVerified!==true)issues.push(REASONS.SOURCE);
  if(!url(row.url_oficial||row.url_fuente))issues.push(REASONS.OFFICIAL_LINK);
  if(!iso(row.fecha_oficial))issues.push(REASONS.DATE);
  if(opts.scopeVerified!==true)issues.push(REASONS.SCOPE);
  if(!string(row.dedupe_key))issues.push(REASONS.DEDUPE);
  if(classification==='HITO'||classification==='CAMBIO_IMPORTANTE'){
    if(!string(row.convocatoria_id)||!/^OPO-/.test(string(row.convocatoria_id)))issues.push(REASONS.PARENT);
    if(!/^EVT-/.test(string(row.evento_id))||!string(row.evento_dedupe_key)||!string(row.tipo_evento))issues.push(REASONS.DEDUPE);
  }else if(classification==='NUEVA'){
    if(opts.remuneratedPublicJob!==true||opts.accessType!=='LIBRE')issues.push(REASONS.PUBLIC);
    if(opts.requirementsVerified!==true)issues.push(REASONS.REQUIREMENTS);
    if(opts.applicantsVerified!==true||!iso(row.fecha_inicio_plazo)||!iso(row.fecha_fin_plazo))issues.push(REASONS.DEADLINE);
  }
  return {revision_id,classification,canPublish:issues.length===0,issues:[...new Set(issues)],nextState:issues.length?'APROBADA_PENDIENTE_VALIDACION':'LISTA_PARA_ESCRITURA'};
}
function confirmPublication(row,ack){
  // Solo el acuse de escritura más la relectura de la misma identidad acredita publicación.
  const event=['HITO','CAMBIO_IMPORTANTE'].includes(kind(row));
  const target=string(event?row.evento_id:row.convocatoria_id);
  const sameId=target&&string(ack?.id)===target;
  const sameDedupe=string(ack?.evento_dedupe_key||ack?.dedupe_key)===string(row.evento_dedupe_key||row.dedupe_key);
  return Boolean(sameId&&sameDedupe&&ack?.published===true&&ack?.readback===true&&ack?.urlVisible===true);
}
function noticeCategory(row={},opts={}){
  const c=kind(row);
  if(c==='ERROR_FUENTE')return 'INFORME_TECNICO';
  if(c==='HITO'||c==='CAMBIO_IMPORTANTE')return 'CAMBIO_DE_CONVOCATORIA';
  if(c==='LLAMAMIENTO_BOLSA')return 'SOLO_INTEGRANTES_BOLSA';
  if(c==='EXCLUIDA')return 'EXCLUIR';
  if(opts.officialVerified!==true)return 'PENDIENTE_DE_VERIFICAR';
  if(opts.openToNewApplicants===true&&opts.deadlineVerified===true)return 'INSCRIPCION_ABIERTA';
  return 'SIN_INSCRIPCION_CONFIRMADA';
}
function formatNotice(row={},opts={}){
  const category=noticeCategory(row,opts);
  if(category==='INFORME_TECNICO'||category==='EXCLUIR')return null;
  const labels={CAMBIO_DE_CONVOCATORIA:'CAMBIO EN UNA CONVOCATORIA EXISTENTE',SOLO_INTEGRANTES_BOLSA:'LLAMAMIENTO SOLO PARA PERSONAS DE LA BOLSA',PENDIENTE_DE_VERIFICAR:'PENDIENTE DE VERIFICAR',INSCRIPCION_ABIERTA:'INSCRIPCIÓN ABIERTA A NUEVAS PERSONAS',SIN_INSCRIPCION_CONFIRMADA:'NO HAY INSCRIPCIÓN ABIERTA CONFIRMADA'};
  const title=string(row.titulo||row.title).replace(/^\d{3}\.\d{3}\.-\s*/,'').slice(0,175);
  const organism=string(row.organismo)||'Organismo pendiente de verificar';
  const lines=['OpoRadarCádiz — '+labels[category],title,organism];
  if(opts.openToNewApplicants===true&&opts.deadlineVerified===true&&iso(row.fecha_fin_plazo))lines.push('Ultimo dia para solicitar: '+row.fecha_fin_plazo);
  if(category==='SOLO_INTEGRANTES_BOLSA')lines.push('No se puede entrar en la bolsa desde cero mediante este llamamiento; consulta los requisitos oficiales.');
  if(category==='CAMBIO_DE_CONVOCATORIA')lines.push('No es una plaza nueva: consultar la convocatoria original.');
  if(opts.requirementsText)lines.push('Requisitos: '+string(opts.requirementsText).slice(0,220));
  if(url(row.url_oficial||row.url_fuente))lines.push('Documento oficial: '+string(row.url_oficial||row.url_fuente));
  lines.push('Estado: '+(opts.officialVerified===true?'Revisado':'Pendiente de comprobacion oficial'));
  return lines.join('\n');
}
function uniqueNotices(rows=[]){
  const seen=new Set(),out=[];
  for(const row of rows){
    if(noticeCategory(row)==='INFORME_TECNICO'||noticeCategory(row)==='EXCLUIR')continue;
    const dedupe=string(row.evento_dedupe_key||row.dedupe_key);
    const key=dedupe&&kind(row)+'|'+dedupe;
    if(!key||seen.has(key))continue;
    seen.add(key);out.push(row);
  }
  return out;
}
if(typeof module!=='undefined'&&module.exports)module.exports={parseCallback,titleKind,kind,decisionPatch,validateDecision,confirmPublication,noticeCategory,formatNotice,uniqueNotices,iso,url};
