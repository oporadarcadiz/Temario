// Script privado, propiedad de oporadarcadiz@gmail.com. No desplegar como aplicación web.
const AULA2_URL='https://jtyjdrrxmuppulbekfai.supabase.co/functions/v1/aula2-notificaciones';
const AULA2_ADMIN='oporadarcadiz@gmail.com';
function aula2Rpc_(body){
 const key=PropertiesService.getScriptProperties().getProperty('AULA2_WORKER_SECRET');
 if(!key||!(/^[a-f0-9]{64}$/.test(key)))throw Error('Falta configuración privada');
 const r=UrlFetchApp.fetch(AULA2_URL,{method:'post',contentType:'application/json',headers:{'x-aula2-worker-secret':key},payload:JSON.stringify(body),muteHttpExceptions:true,followRedirects:false});
 if(r.getResponseCode()!==200)throw Error('Servicio de avisos no disponible (HTTP '+r.getResponseCode()+')');
 return JSON.parse(r.getContentText());
}
function aula2Mensaje_(ev){
 if(ev.tipo==='SOLICITUD'&&ev.para===AULA2_ADMIN)
  return {to:AULA2_ADMIN,subject:'OpoRadarCádiz · Nueva solicitud de Aula 2',body:'Hay una nueva solicitud de acceso a Aula 2 con justificante guardado.\n\nRevisa el justificante en el panel de administración:\nhttps://oporadar-cadiz.pages.dev/aulas/subalterno/revision-solicitudes.html\n\nNo se ha aprobado automáticamente.'};
 if(ev.tipo==='APROBACION'&&typeof ev.para==='string'&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(ev.para))
  return {to:ev.para,subject:'OpoRadarCádiz · ¡Tu acceso a Aula 2 está activado!',body:'¡Bienvenido/a a Aula 2! Hemos verificado tu solicitud y activado tu acceso.\n\nEntra desde https://oporadar-cadiz.pages.dev/aulas/subalterno/ con el correo que registraste. Ya puedes disfrutar de las seis fichas del Libro Test Subalterno.\n\nSi tienes dudas, responde a este correo.\nEquipo OpoRadarCádiz'};
 throw Error('Evento no válido');
}
function aula2Confirmar_(ev,estado){
 let last;
 // El acuse es idempotente: repetirlo no repite el envío.
 for(let i=0;i<3;i++){try{if(aula2Rpc_({accion:'finalizar',id:ev.id,lease:ev.lease,estado}).ok===true)return;}catch(e){last=e;}}
 throw Error('Acuse de aviso sin confirmar; revisar cola antes de reenviar');
}
function procesarAvisosAula2(){
 const lock=LockService.getScriptLock(); if(!lock.tryLock(1000))return;
 try {
  for(let i=0;i<5&&MailApp.getRemainingDailyQuota()>0;i++){
   const ev=aula2Rpc_({accion:'reclamar'}).evento; if(!ev)return;
   let mensaje; try{mensaje=aula2Mensaje_(ev);}catch(e){aula2Confirmar_(ev,'INCIERTA');throw Error('Evento pendiente de revisión');}
   try{MailApp.sendEmail({...mensaje,name:'OpoRadarCádiz',replyTo:AULA2_ADMIN});}
   catch(e){aula2Confirmar_(ev,'INCIERTA');throw Error('Envío incierto; no se repetirá automáticamente');}
   aula2Confirmar_(ev,'ENVIADA');
  }
 } finally {lock.releaseLock();}
}
function probarCorreoAula2(){
 // Ejecutar una sola vez, solo al buzón del proyecto, nunca a compradores.
 MailApp.sendEmail({to:AULA2_ADMIN,subject:'[PRUEBA] OpoRadarCádiz · avisos de Aula 2',body:'Prueba de envío del sistema de notificaciones. No corresponde a ninguna compra ni activa accesos.',name:'OpoRadarCádiz',replyTo:AULA2_ADMIN});
}
function instalarAvisosAula2(){
 // Ejecutar solo tras revisar, aplicar y comprobar el SQL y el secreto.
 if(!PropertiesService.getScriptProperties().getProperty('AULA2_WORKER_SECRET'))throw Error('Falta configuración privada');
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='procesarAvisosAula2'))
  ScriptApp.newTrigger('procesarAvisosAula2').timeBased().everyMinutes(5).create();
}
function pausarAvisosAula2(){
 ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='procesarAvisosAula2').forEach(t=>ScriptApp.deleteTrigger(t));
}
