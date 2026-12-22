// Adaptación del módulo existente progreso-cuenta-ficha1.mjs (V3).
// Exclusivamente servidor privado. NO crea autenticación, permisos, almacenamiento ni endpoints.
// Inyectar las dependencias reales de MADRE antes de una eventual integración.
const err=(code,msg)=>Object.assign(new Error(msg),{code});
const validId=s=>typeof s==='string'&&s.trim()!==''&&s.length<=200;
const AULA='aula2-subalterno';
const MODES=Object.freeze(['tests-por-temas','tests-aleatorios','simulacros']);
const clone=v=>JSON.parse(JSON.stringify(v));
function requireMode(mode){
  if(!MODES.includes(mode))throw err(400,'Modalidad no disponible en este adaptador');
  return mode;
}
function canonicalItems(items){
  if(!Array.isArray(items)||!items.length)throw err(409,'Resultado de servidor incompleto');
  const seen=new Set();
  return items.map(i=>{
    if(!i||!validId(i.questionId)||seen.has(i.questionId)||!Number.isInteger(i.tema_id)||i.tema_id<1||i.tema_id>10||!['correcta','incorrecta','omitida'].includes(i.resultado))throw err(409,'Resultado de servidor no válido');
    seen.add(i.questionId);
    return {questionId:i.questionId,tema_id:i.tema_id,resultado:i.resultado};
  });
}
function canonicalStored(a,mode){
  if(!a||!validId(a.id)||!MODES.includes(a.mode)||(mode&&a.mode!==mode)||!Number.isFinite(Date.parse(a.completedAt)))throw err(503,'Registro de progreso inconsistente');
  return {id:a.id,mode:a.mode,completedAt:new Date(a.completedAt).toISOString(),items:canonicalItems(a.items)};
}
function canonicalAttempt(session,principal,mode){
  if(!session||session.userId!==principal.userId||session.aula!==AULA||session.mode!==mode)throw err(404,'Sesión no encontrada');
  if(session.finalized!==true||!validId(session.id)||!Number.isFinite(Date.parse(session.completedAt)))throw err(409,'Sesión todavía no finalizada o incompleta');
  return {id:session.id,mode,completedAt:new Date(session.completedAt).toISOString(),items:canonicalItems(session.items)};
}
const count=()=>({aciertos:0,fallos:0,omitidas:0});
function add(c,r){c[r==='correcta'?'aciertos':r==='incorrecta'?'fallos':'omitidas']++;}
export function resumirProgreso(attempts,marks){
  // Única función agregadora, conservada del módulo V3.
  const all=count(),temas={},questions=new Map(),pending=new Map();
  const ordered=[...attempts].sort((a,b)=>a.completedAt.localeCompare(b.completedAt)||a.id.localeCompare(b.id));
  for(const a of ordered){
    for(const i of a.items){
      add(all,i.resultado);
      temas[i.tema_id]??=count();add(temas[i.tema_id],i.resultado);
      const q=questions.get(i.questionId)??count();add(q,i.resultado);
      questions.set(i.questionId,q);
      if(i.resultado==='incorrecta')pending.set(i.questionId,{questionId:i.questionId,tema_id:i.tema_id,fecha:a.completedAt});
      else if(i.resultado==='correcta')pending.delete(i.questionId);
    }
  }
  return {sesiones:ordered.length,preguntas_distintas:questions.size,totales:all,por_tema:temas,errores_pendientes:[...pending.values()],preguntas_marcadas:marks.filter(x=>x.marcada===true),estados_marcado:marks,por_pregunta:Object.fromEntries(questions)};
}
function safeSnapshot(snapshot,mode){
  if(!snapshot||!Array.isArray(snapshot.attempts)||!Array.isArray(snapshot.marks))throw err(503,'Progreso no disponible');
  const ids=new Set(),markIds=new Set(),questionThemes=new Map();
  const attempts=snapshot.attempts.map(a=>{
    const n=canonicalStored(a,mode);if(ids.has(n.id))throw err(503,'Progreso duplicado');ids.add(n.id);
    for(const i of n.items){
      const t=questionThemes.get(i.questionId);
      if(t!==undefined&&t!==i.tema_id)throw err(503,'Asociación de tema inconsistente');
      questionThemes.set(i.questionId,i.tema_id);
    }
    return n;
  });
  const marks=snapshot.marks.map(m=>{
    if(!m||!validId(m.questionId)||typeof m.marcada!=='boolean'||!Number.isSafeInteger(m.version)||m.version<0||markIds.has(m.questionId))throw err(503,'Marcado inconsistente');
    markIds.add(m.questionId);
    return {questionId:m.questionId,marcada:m.marcada,version:m.version};
  });
  return {attempts,marks};
}
export function crearProgresoAula2({autorizarAula2,leerSesionServidor,esPreguntaAutorizada,repo}={}){
  if([autorizarAula2,leerSesionServidor,esPreguntaAutorizada,repo?.insertAttemptIfAbsent,repo?.readSnapshot,repo?.setMarkCAS].some(x=>typeof x!=='function'))throw Error('Dependencias de seguridad y almacenamiento imprescindibles');
  async function principal(request){
    // Identidad y derecho comprobados por MADRE en servidor. Nunca del cuerpo ni localStorage.
    const p=await autorizarAula2(request);
    if(!p||!validId(p.userId)||p.aula!==AULA||p.autorizado!==true)throw err(403,'Acceso no autorizado');
    return {userId:p.userId,aula:AULA};
  }
  async function guardarSesionFinalizada(request,sessionId,mode){
    const p=await principal(request);requireMode(mode);
    if(!validId(sessionId))throw err(400,'ID no válido');
    const a=canonicalAttempt(await leerSesionServidor(p,sessionId),p,mode);
    if(a.id!==sessionId)throw err(409,'Identificador de sesión inconsistente');
    // No guardar resultados de IDs fuera del catálogo autorizado.
    const permisos=await Promise.all(a.items.map(i=>esPreguntaAutorizada(p,i.questionId)));
    if(permisos.some(v=>v!==true))throw err(404,'Pregunta no disponible');
    // Contrato existente: inserción atómica única (aula, usuario, sesión).
    // Mismo ID con otro contenido/modalidad debe devolver conflict, no duplicate.
    const saved=await repo.insertAttemptIfAbsent(p,a);
    if(saved?.status==='conflict')throw err(409,'Conflicto de sesión ya guardada');
    if(!saved||!['created','duplicate'].includes(saved.status))throw err(503,'No se ha confirmado el guardado');
    return {sincronizado:true,duplicado:saved.status==='duplicate'};
  }
  async function consultarModalidad(request,mode){
    const p=await principal(request);requireMode(mode);
    const {attempts,marks}=safeSnapshot(await repo.readSnapshot(p,mode),mode);
    return clone(resumirProgreso(attempts,marks));
  }
  async function consultar(request){
    const p=await principal(request);
    // El mismo repositorio debe ofrecer una lectura consistente de F1+F2.
    // No sumar dos snapshots independientes: podría perder datos concurrentes.
    if(typeof repo.readSnapshotAll!=='function')throw err(503,'Lectura conjunta pendiente de integración con MADRE');
    const {attempts,marks}=safeSnapshot(await repo.readSnapshotAll(p,MODES));
    const total=resumirProgreso(attempts,marks);
    const por_modalidad=Object.fromEntries(MODES.map(mode=>{
      const s=resumirProgreso(attempts.filter(a=>a.mode===mode),marks);
      // Los errores pendientes son comunes y se resuelven desde cualquier ficha.
      // No exponer versiones contradictorias de pendientes por modalidad.
      return [mode,{sesiones:s.sesiones,preguntas_distintas:s.preguntas_distintas,totales:s.totales,por_tema:s.por_tema}];
    }));
    return clone({...total,por_modalidad});
  }
  async function marcar(request,{questionId,marcada,version}={}){
    const p=await principal(request);
    if(!validId(questionId)||typeof marcada!=='boolean'||!Number.isSafeInteger(version)||version<0)throw err(400,'Marcado no válido');
    if(await esPreguntaAutorizada(p,questionId)!==true)throw err(404,'Pregunta no disponible');
    const outcome=await repo.setMarkCAS(p,{questionId,marcada,version});
    if(outcome?.status==='conflict')throw err(409,'Marcado actualizado desde otro dispositivo; recarga');
    if(outcome?.status!=='saved'||!Number.isSafeInteger(outcome.version)||outcome.version<=version)throw err(503,'No se confirmó el marcado');
    return {sincronizado:true,questionId,marcada,version:outcome.version};
  }
  const facade=mode=>Object.freeze({
    guardarSesionFinalizada:(request,id)=>guardarSesionFinalizada(request,id,mode),
    consultar:request=>consultarModalidad(request,mode),
    consultarConjunto:consultar,
    marcar
  });
  return Object.freeze({ficha1:facade(MODES[0]),ficha2:facade(MODES[1]),ficha3:facade(MODES[2]),guardarSesionFinalizada,consultar,marcar});
}
export function crearProgresoFicha1(deps){return crearProgresoAula2(deps).ficha1;}
export function crearProgresoFicha2(deps){return crearProgresoAula2(deps).ficha2;}

export function crearProgresoFicha3(deps){return crearProgresoAula2(deps).ficha3;}
