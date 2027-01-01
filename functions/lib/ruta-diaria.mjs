// OpoRadar Cádiz: ruta diaria. Servidor. No modifica tablas de test, errores o notas.
const CATALOGS = Object.freeze({2:{label:'Subalterno · Cádiz',exam:'2027-02-21'},3:{label:'AUX C2 · Diputación de Cádiz',exam:null},4:{label:'TAG A1 · Diputación de Cádiz',exam:null}});
const MINUTES=[10,20,30,45,60], WEEKS=[4,6,8,12], MS=86400000;
export const dayMadrid=(d=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const date=s=>new Date(s+'T12:00:00Z');
const dayadd=(s,n)=>new Date(date(s).getTime()+MS*n).toISOString().slice(0,10);
const diff=(a,b)=>Math.round((date(b)-date(a))/MS);
const weekday=s=>date(s).getUTCDay();
// F5: la fuente privada es la misma que utilizan las fichas existentes.
// Su autocomprobación es normalmente de respuesta abierta, no una clave objetiva.
const TOPICS={2:10,3:24,4:35};
const validText=(s,max=1500)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
export function validateCatalog(aula,c){
  const n=TOPICS[aula];if(!c||!n||!Array.isArray(c.temas)||c.temas.length!==n||!Array.isArray(c.explicaciones)||c.explicaciones.length<n||c.explicaciones.length>350)return false;
  if(aula!==2&&(c.aula!==aula||c.version!==1||c.nivel!==(aula===3?'C2':'A1')))return false;
  const ids=new Set(c.temas.map(t=>t.id)),fids=new Set(c.explicaciones.map(e=>e.id));
  if(ids.size!==n||fids.size!==c.explicaciones.length)return false;
  if(c.temas.some(t=>!Number.isInteger(t.id)||t.id<1||t.id>n||!validText(t.nombre,1000)||t.numExplicaciones!==c.explicaciones.filter(e=>e.tema===t.id).length||t.numExplicaciones<1))return false;
  return c.explicaciones.every(e=>typeof e.id==='string'&&/^[A-Za-z0-9._-]{1,160}$/.test(e.id)&&Number.isInteger(e.tema)&&ids.has(e.tema)&&validText(e.titulo,500));
}
function checkFor(e){
  const a=e?.estudio?.version===1?e.estudio.autocomprobacion:null;
  if(validText(a?.pregunta)&&validText(a?.respuesta))return {prompt:a.pregunta,model:a.respuesta};
  const v=e?.visual;
  if(validText(v?.pregunta)&&validText(v?.respuesta))return {prompt:v.pregunta,model:v.respuesta};
  const c=e?.comprobacion;
  if(validText(c?.enunciado)&&validText(c?.respuestaOrientativa))return {prompt:c.enunciado,model:c.respuestaOrientativa};
  return null;
}
// Cache privada y efímera del Worker. Solo catálogo común validado, no identidad,
// tokens, sesiones, progreso o errores. No se usa Cache API/CDN ni persistencia.
const CATALOG_TTL_MS=5*60*1000,CATALOG_MAX_KEYS=12,catalogCache=new Map();
function commonCatalog(c){
  return {
    temas:c.temas.map(t=>({id:t.id,nombre:t.nombre,numExplicaciones:t.numExplicaciones})),
    explicaciones:c.explicaciones.map(e=>{
      const check=checkFor(e);
      return {id:e.id,tema:e.tema,titulo:e.titulo,...(check?{comprobacion:{enunciado:check.prompt,respuestaOrientativa:check.model}}:{})};
    })
  };
}
function catalogKey(ctx,aula){
  try{
    const raw=ctx?.env?.SUPABASE_URL;if(typeof raw!=='string'||!raw)return null;
    const url=new URL(raw);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)return null;
    return aula+'|'+url.href.replace(/\/+$/,'');
  }catch{return null;}
}
async function cachedCatalog({ctx,aula,now,load}){
  const key=catalogKey(ctx,aula);
  if(!key)return commonCatalog(await load());
  const usable=e=>{const clock=now().getTime();return e?.value&&clock>=e.loadedAt&&clock<e.expiresAt;};
  // Eliminar también los demás registros caducados al haber actividad en el Worker.
  // El aislamiento puede desaparecer en cualquier momento: la caché nunca es necesaria.
  const instant=now().getTime();
  for(const [k,e] of catalogCache){
    if(e.pending ? instant-e.startedAt>=CATALOG_TTL_MS : !usable(e))catalogCache.delete(k);
  }
  let existing=catalogCache.get(key);
  if(usable(existing))return existing.value;
  // Workers prohíbe compartir I/O entre solicitudes. Solo se observa un marcador
  // de memoria y se espera un máximo de 100ms con un timer propio de esta petición.
  // Nunca se comparte Promise, Request, Response ni stream de otro contexto.
  for(let i=0;existing?.pending&&i<4;i++){
    await new Promise(resolve=>setTimeout(resolve,25));
    existing=catalogCache.get(key);if(usable(existing))return existing.value;
  }
  // Caducado/fallido: borrar ANTES de recargar. Numerosas peticiones en frío pueden
  // duplicar la consulta tras la espera acotada; no bloquear ni servir un valor viejo.
  catalogCache.delete(key);
  if(catalogCache.size>=CATALOG_MAX_KEYS){
    const evict=[...catalogCache].find(([,e])=>!e.pending);
    if(evict)catalogCache.delete(evict[0]);
    else return commonCatalog(await load());
  }
  const entry={pending:true,startedAt:now().getTime()};catalogCache.set(key,entry);
  try{
    const value=commonCatalog(await load()),loadedAt=now().getTime();
    if(catalogCache.get(key)===entry)catalogCache.set(key,{value,loadedAt,expiresAt:loadedAt+CATALOG_TTL_MS});
    return value;
  }catch(error){if(catalogCache.get(key)===entry)catalogCache.delete(key);throw error;}
}
function plannedIndex(prefs,start,d){const elapsed=Math.max(0,diff(start,d));let n=Math.floor(elapsed/7)*prefs.weekdays.length;for(let i=elapsed-elapsed%7;i<elapsed;i++)if(prefs.weekdays.includes(weekday(dayadd(start,i))))n++;return n;}
export function selectDailyCard(c,theme,round,existingId){
  const options=c.explicaciones.filter(e=>e.tema===theme);
  const card=existingId?options.find(e=>e.id===existingId):options[round%options.length];
  if(!card)return null;const check=checkFor(card);
  return {id:card.id,title:card.titulo,theme,themeName:c.temas.find(t=>t.id===theme).nombre,prompt:check?.prompt||null,model:check?.model||null};
}
const publicCard=({model,...rest})=>rest;
const prefDefault=day=>({minutes:20,weekdays:[1,2,3,4,5,6],horizon_weeks:8,start_day:day,version:0});
const validPref=b=>MINUTES.includes(b.minutes)&&WEEKS.includes(b.horizon_weeks)&&Array.isArray(b.weekdays)&&b.weekdays.length>=1&&b.weekdays.length<=7&&new Set(b.weekdays).size===b.weekdays.length&&b.weekdays.every(x=>Number.isInteger(x)&&x>=0&&x<=6)&&Number.isSafeInteger(b.version)&&b.version>=0;
const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(date(s).getTime())&&date(s).toISOString().slice(0,10)===s;
const answered=s=>Number(s.resumen?.aciertos||0)+Number(s.resumen?.errores??s.resumen?.fallos??0);
const asDay=s=>{try{return dayMadrid(new Date(s))}catch{return ''}};
function historyMap(sessions,events,themeFor){
  const map=new Map();const get=d=>{if(!map.has(d))map.set(d,{lesson:false,test:false,review:false,recovered:false});return map.get(d)};
  for(const e of events){if(e.kind==='contrasted'){const t=get(e.study_day);t.lesson=true;t.theme=e.theme;t.cardId=e.lesson_id;}if(e.kind==='recovered')get(e.study_day).recovered=true;}
  for(const s of sessions){if(s.estado!=='FINALIZADA'||!s.finalizada_en)continue;const d=asDay(s.finalizada_en);if(!d)continue;const t=get(d),theme=t.theme||themeFor(d);
    if(s.modo==='test_tema'&&Array.isArray(s.temas)&&s.temas.length===1&&Number(s.temas[0])===theme&&answered(s)>=3)t.test=true;
    if(s.modo==='repaso_errores'&&answered(s)>=1)t.review=true}
  return map;
}
export function makePlan({aula,today,prefs,sessions,events,pending,catalog}){
  const cfg=CATALOGS[aula],start=validDay(prefs.start_day)?prefs.start_day:today,topics=TOPICS[aula],themeFor=d=>1+plannedIndex(prefs,start,d)%topics;
  const history=historyMap(sessions,events,themeFor), current=history.get(today)||{},end=cfg.exam||dayadd(start,prefs.horizon_weeks*7);
  const studyAllowed=prefs.weekdays.includes(weekday(today))&&today<end;
  let missed=[],recoverCount=0,studiedDays=0;const lookback=diff(start,today)>84?dayadd(today,-84):start;
  for(let d=lookback;d<today&&d<end;d=dayadd(d,1)){if(!prefs.weekdays.includes(weekday(d)))continue;let v=history.get(d)||{};if(v.lesson&&v.test){studiedDays++;continue;}if(v.recovered)recoverCount++;else missed.push(d)}
  let available=0;for(let d=today;d<end;d=dayadd(d,1))if(prefs.weekdays.includes(weekday(d)))available++;
  const estimatedExtra=available?Math.ceil(recoverCount*prefs.minutes/available):0,extra=Math.min(15,estimatedExtra),minutes=prefs.minutes+extra,phase=[Math.floor(minutes*.4),Math.ceil(minutes*.35),minutes-Math.floor(minutes*.4)-Math.ceil(minutes*.35)];
  const theme=current.theme||themeFor(today),round=Math.floor(plannedIndex(prefs,start,today)/topics);
  const card=selectDailyCard(catalog,theme,round,current.cardId);
  const week=Array.from({length:7},(_,i)=>{const d=dayadd(today,i),v=history.get(d)||{};return {day:d,status:v.lesson&&v.test?'completado':d>=end||!prefs.weekdays.includes(weekday(d))?'descanso':'pendiente'}});
  return {theme,topics,themeName:catalog.temas.find(t=>t.id===theme).nombre,label:cfg.label,exam:cfg.exam,deadline:end,today,remaining:Math.max(0,diff(today,end)),studyAllowed,available,missed,extra,estimatedExtra,phase,studiedDays,week,prefs:{minutes:prefs.minutes,weekdays:prefs.weekdays,horizon_weeks:prefs.horizon_weeks,version:prefs.version},ficha:card?publicCard(card):null,fichaContrastada:!!current.lesson,testDone:!!current.test,reviewDone:!!current.review,reviewNotNeeded:pending===0,pending};
}
export async function rutaDiaria({ctx,req,aula,sb,requireActiva,consumirLimite,ok,err,now=()=>new Date()}){
  if(!CATALOGS[aula])throw err(404,'NO_DISPONIBLE','Ruta no disponible.');
  if(!['GET','POST'].includes(req.method))throw err(405,'OPERACION_NO_VALIDA','Operación no válida.');
  const u=await requireActiva(ctx,req);
  await consumirLimite(ctx,'catalogo',u.userId);
  const uid=encodeURIComponent(u.userId),today=dayMadrid(now()),base='user_id=eq.'+uid+'&aula=eq.'+aula;
  const Q=(table,query)=>sb(ctx,'GET',table,{query:'?'+query});
  const readPref=async()=>{const r=await Q('opo_ruta_preferencias',base+'&limit=1');if(!Array.isArray(r))throw err(503,'RUTA_NO_VERIFICADA','No se pudo consultar la ruta.');return r[0]||prefDefault(today);};
  // Pagination: only known own rows, no bank, no question content, deterministic order.
  async function all(table,query){let out=[];for(let offset=0;offset<10000;offset+=500){let r=await Q(table,query+'&limit=500&offset='+offset);if(!Array.isArray(r))throw err(503,'RUTA_NO_VERIFICADA','No se pudo verificar el progreso.');out.push(...r);if(r.length<500)return out;}throw err(503,'RUTA_NO_VERIFICADA','Demasiados registros para verificar el progreso.');}
  const prefix='aula'+aula+'_';
  async function getCatalog(){return cachedCatalog({ctx,aula,now,load:async()=>{const rows=await Q(aula===2?'aula2_ficha5_contenido_preview':'aula'+aula+'_catalogo_estudio',aula===2?'select=contenido&clave=eq.catalogo&limit=1':'select=contenido&slug=eq.temario-visual&limit=1');const c=rows?.length===1?rows[0].contenido:null;if(!validateCatalog(aula,c))throw err(503,'CATALOGO_NO_VERIFICADO','No se pudo verificar el temario de esta aula.');return c;}});}
  async function plan(catalog){const prefs=await readPref();const oldest=dayadd(today,-85);catalog=catalog||await getCatalog();
    const [sessions,events,pendingRows]=await Promise.all([
      all(prefix+'test_sesion','select=id,estado,modo,temas,finalizada_en,resumen&user_id=eq.'+uid+'&estado=eq.FINALIZADA&finalizada_en=gte.'+oldest+'T00%3A00%3A00Z&order=finalizada_en.asc,id.asc'),
      all('opo_ruta_eventos','select=study_day,kind,theme,lesson_id&'+base+'&study_day=gte.'+oldest+'&order=study_day.asc,kind.asc'),
      all(prefix+'progreso_pregunta','select=pregunta_uid&user_id=eq.'+uid+'&ultimo_resultado=in.(ERROR,BLANCO)&order=pregunta_uid.asc')
    ]);
    return makePlan({aula,today,prefs,sessions,events,pending:pendingRows.length,catalog});
  }
  if(req.method==='GET')return ok({plan:await plan()});
  const origin=req.headers.get('Origin');if(origin&&origin!==new URL(req.url).origin)throw err(403,'ORIGEN_NO_VALIDO','Origen no válido.');
  if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))throw err(415,'FORMATO_NO_VALIDO','Formato no válido.');
  const reader=req.body?.getReader();if(!reader)throw err(400,'REQUEST_NO_VALIDO','Solicitud no válida.');let size=0;const decoder=new TextDecoder('utf-8',{fatal:true});let raw='';try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();throw err(413,'SOLICITUD_DEMASIADO_GRANDE','Solicitud demasiado grande.');}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}catch(e){if(e.status)throw e;throw err(400,'REQUEST_NO_VALIDO','Solicitud no válida.');}
  let b;try{b=JSON.parse(raw)}catch{throw err(400,'REQUEST_NO_VALIDO','Solicitud no válida.')}
  if(!b||typeof b!=='object'||Array.isArray(b))throw err(400,'REQUEST_NO_VALIDO','Solicitud no válida.');
  // Never read user_id, aula, day or completion flags supplied by the browser.
  if(b.action==='preferences'){
    if(!validPref(b))throw err(400,'PREFERENCIAS_INVALIDAS','Elige minutos y días válidos.');
    const prev=await readPref();if(prev.version!==b.version)throw err(409,'RUTA_ACTUALIZADA','El plan cambió. Actualiza e inténtalo de nuevo.');
    const body={minutes:b.minutes,weekdays:b.weekdays,horizon_weeks:b.horizon_weeks,version:prev.version+1,updated_at:now().toISOString()};
    if(prev.version===0){const r=await sb(ctx,'POST','opo_ruta_preferencias',{query:'?on_conflict=user_id,aula',body:{...body,user_id:u.userId,aula,start_day:today},prefer:'resolution=ignore-duplicates,return=representation'});if(!r?.length)throw err(409,'RUTA_ACTUALIZADA','Actualiza e inténtalo de nuevo.');}
    else{if(!CATALOGS[aula].exam&&dayadd(prev.start_day,prev.horizon_weeks*7)<=today)body.start_day=today;
      const r=await sb(ctx,'PATCH','opo_ruta_preferencias',{query:'?'+base+'&version=eq.'+prev.version,body,prefer:'return=representation'});if(!r?.length)throw err(409,'RUTA_ACTUALIZADA','Actualiza e inténtalo de nuevo.');}
    return ok({plan:await plan()});
  }
  if(b.action==='ficha'){
    const catalog=await getCatalog(),p=await plan(catalog),card=p.ficha?catalog.explicaciones.find(e=>e.id===p.ficha.id&&e.tema===p.theme):null;
    const check=checkFor(card);
    if(!card||b.ficha!==card.id||!check||typeof b.answer!=='string'||b.answer.trim().length<3||b.answer.trim().length>1000)throw err(400,'FICHA_NO_VALIDA','Escribe tu respuesta a la ficha indicada.');
    // No transmitir, guardar ni registrar libre texto del alumno. No corregir automáticamente.
    const initial=await readPref();if(initial.version===0){await sb(ctx,'POST','opo_ruta_preferencias',{query:'?on_conflict=user_id,aula',body:{...prefDefault(today),version:1,user_id:u.userId,aula,updated_at:now().toISOString()},prefer:'resolution=ignore-duplicates,return=minimal'});}
    await sb(ctx,'POST','opo_ruta_eventos',{query:'?on_conflict=user_id,aula,study_day,kind',body:{user_id:u.userId,aula,study_day:today,kind:'contrasted',theme:p.theme,lesson_id:card.id},prefer:'resolution=ignore-duplicates,return=minimal'});
    return ok({selfAssessment:true,model:check.model,plan:await plan(catalog)});
  }
  if(b.action==='recover'){
    const p=await plan();if(!p.available)throw err(409,'SIN_JORNADAS','No quedan jornadas en el horizonte actual.');
    if(p.missed.length)await sb(ctx,'POST','opo_ruta_eventos',{query:'?on_conflict=user_id,aula,study_day,kind',body:p.missed.map(d=>({user_id:u.userId,aula,study_day:d,kind:'recovered',theme:null,lesson_id:null})),prefer:'resolution=ignore-duplicates,return=minimal'});
    return ok({plan:await plan()});
  }
  throw err(400,'OPERACION_NO_VALIDA','Operación no válida.');
}
