/** Candidato de integración Cloudflare Pages. Sin secretos, sin datos ni llamadas automáticas.
 * El despliegue necesita aprobación tras revisión del circuito de alta y de la rama actual.
 */
// Production preparation: do not activate accounts, requests or decisions, even if a flag is accidentally configured.
const PREPARACION=true;
const HEADERS={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
const fail=(code,msg)=>Object.assign(new Error(msg),{status:code});
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const int=(x,min,max)=>typeof x==='number'&&Number.isInteger(x)&&x>=min&&x<=max;
const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
async function auth(ctx,request){
 const url=ctx.env.SUPABASE_URL?.replace(/\/+$/,''), key=ctx.env.SUPABASE_ANON_KEY||ctx.env.SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key||!ctx.env.SUPABASE_SERVICE_ROLE_KEY)return Promise.reject(fail(503,'Servicio no configurado'));
 const tok=(request.headers.get('authorization')||'').match(/^Bearer ([A-Za-z0-9_.-]{20,8192})$/i)?.[1];
 if(!tok)throw fail(401,'Inicia sesión con el enlace de acceso');
 const res=await fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+tok,Accept:'application/json'},cache:'no-store'});
 if(!res.ok)throw fail(401,'Sesión caducada o no válida');
 const user=await res.json();if(!uuid(user.id)||user.is_anonymous===true||!user.email_confirmed_at)throw fail(401,'Sesión no confirmada');
 return user.id;
}
async function rpc(ctx,name,params){
 const url=ctx.env.SUPABASE_URL.replace(/\/+$/,''),key=ctx.env.SUPABASE_SERVICE_ROLE_KEY;
 const res=await fetch(url+'/rest/v1/rpc/aula5_sas_'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(params),cache:'no-store'});
 if(!res.ok){const e=await res.json().catch(()=>({}));switch(e.code){case '42501':throw fail(403,'No tienes acceso SAS activo o la operación no te pertenece.');case '22023':throw fail(400,'Petición inválida o no hay preguntas en esta modalidad.');case '23505':throw fail(409,'Ya existe un acceso o solicitud que necesita revisión.');case '55000':throw fail(409,'Intento cerrado o tiempo agotado.');case '54000':throw fail(429,'Has iniciado muchos intentos. Espera un poco.');default:throw fail(502,'No se ha podido completar la operación.');}}
 return res.json();
}
async function body(req){
 if(!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))throw fail(415,'Tipo de contenido no admitido');
 if(Number(req.headers.get('content-length')||0)>24000)throw fail(413,'Petición demasiado grande');
 let b='';if(!req.body)throw fail(400,'Faltan datos');const reader=req.body.getReader(),dec=new TextDecoder();let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>24000){await reader.cancel();throw fail(413,'Petición demasiado grande');}b+=dec.decode(value,{stream:true})}b+=dec.decode();}finally{reader.releaseLock()}
 try{const x=JSON.parse(b);if(!x||typeof x!=='object'||Array.isArray(x))throw Error();return x}catch{throw fail(400,'Datos inválidos')}
}
async function rate(ctx,kind,subject){
 const secret=ctx.env.AULA5_SAS_RATE_KEY;
 if(!secret||secret.length<32)throw fail(503,'Protección temporal no configurada');
 const e=new TextEncoder(),key=await crypto.subtle.importKey('raw',e.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,e.encode('oporadarcadiz:sas-c2:rate:v1:'+kind+':'+subject)));
 const pseudonym=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
 const r=await rpc(ctx,'rate',{p_clase:kind,p_sujeto:pseudonym});
 if(!r||r.permitido!==true)throw fail(429,'Demasiados intentos. Espera un poco y vuelve a probar.');
}
async function authPublic(ctx,req,u,p){
 // La función no envía correos de verdad mientras no exista habilitación explícita del proyecto.
 if(PREPARACION||ctx.env.AULA5_SAS_AUTH_READY!=='1')throw fail(503,'El acceso SAS todavía no está habilitado');
 const url=ctx.env.SUPABASE_URL?.replace(/\/+$/,''),key=ctx.env.SUPABASE_ANON_KEY||ctx.env.SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key||!ctx.env.SUPABASE_SERVICE_ROLE_KEY)throw fail(503,'Servicio no configurado');
 const ip=(req.headers.get('CF-Connecting-IP')||'').trim().toLowerCase();
 if(!ip||ip.length>45||!/^[0-9a-f:.]+$/.test(ip))throw fail(503,'No se ha podido validar la protección de acceso');
 const expectedOrigin=ctx.env.AULA5_SAS_PUBLIC_ORIGIN;
 if(!expectedOrigin||u.origin!==expectedOrigin)throw fail(403,'El acceso debe iniciarse desde la dirección oficial del aula');
 const v=await body(req);
 if(p==='auth/otp'){
  const email=typeof v.email==='string'?v.email.trim().toLowerCase():'';
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Introduce un correo válido');
  await rate(ctx,'otp_ip',ip);await rate(ctx,'otp_email',email);
  // Solo ruta fija y origen real de la petición, nunca URL proporcionada por navegador.
  const redirect=expectedOrigin+'/aulas/sas-c2/';
  const r=await fetch(url+'/auth/v1/otp?redirect_to='+encodeURIComponent(redirect),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({email,create_user:true})});
  if(!r.ok)throw fail(r.status===429?429:400,'No se ha podido enviar el enlace. Inténtalo más tarde.');
  return out({enviado:true});
 }
 const token=typeof v.token_hash==='string'?v.token_hash:'';
 const type=v.type||'magiclink';
 if(!/^[A-Za-z0-9_-]{20,300}$/.test(token)||!['magiclink','email'].includes(type))throw fail(400,'Enlace inválido');
 await rate(ctx,'verify_ip',ip);
 const r=await fetch(url+'/auth/v1/verify',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({token_hash:token,type})});
 const d=await r.json().catch(()=>({}));if(!r.ok||typeof d.access_token!=='string')throw fail(400,'Enlace caducado o no válido');
 return out({access_token:d.access_token,expires_in:d.expires_in||3600});
}
const MAX_FILE=3*1024*1024;
function mimeProof(buffer){
 const a=new Uint8Array(buffer);
 if(a.length<64||a.length>MAX_FILE)return null;
 const matches=(off,...values)=>values.every((v,i)=>a[off+i]===v);
 if(matches(0,37,80,68,70,45))return ['application/pdf','pdf'];
 if(matches(0,137,80,78,71,13,10,26,10))return ['image/png','png'];
 if(matches(0,255,216,255))return ['image/jpeg','jpg'];
 if(matches(0,82,73,70,70)&&matches(8,87,69,66,80))return ['image/webp','webp'];
 return null;
}
function storageProof(ctx,path){
 const key=ctx.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(pdf|jpg|png|webp)$/.test(path))throw fail(400,'Ruta de justificante inválida');
 return {url:ctx.env.SUPABASE_URL.replace(/\/+$/,'')+'/storage/v1/object/aula5-sas-justificantes/'+path,headers:{apikey:key,Authorization:'Bearer '+key}};
}
async function requestAccess(ctx,req,uid){
 if(PREPARACION||ctx.env.AULA5_SAS_AUTH_READY!=='1'||ctx.env.AULA5_SAS_REQUESTS_READY!=='1')throw fail(503,'Las solicitudes aún no están habilitadas');
 // Body binario directo, formato en cabecera, tamaño verificado durante lectura. Evita multipart/base64 enormes.
 const formato=req.headers.get('X-SAS-Formato');
 if(!['PAPEL','KINDLE'].includes(formato))throw fail(400,'Indica edición en papel o Kindle');
 const current=await rpc(ctx,'estado',{p_user:uid});if(current.estado!=='SIN_ACCESO')throw fail(409,'Ya tienes una autorización; contacta con OpoRadar');
 const pending=await rpc(ctx,'misolicitud',{p_user:uid});if(['PENDIENTE','VERIFICADA'].includes(pending.estado))throw fail(409,'Ya existe una solicitud');
 if(Number(req.headers.get('content-length')||0)>MAX_FILE)throw fail(413,'El justificante supera 3 MB');
 if(!req.body)throw fail(400,'Adjunta tu justificante');
 const chunks=[],reader=req.body.getReader();let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_FILE){await reader.cancel();throw fail(413,'El justificante supera 3 MB')}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
 const format=mimeProof(bytes);if(!format)throw fail(400,'Adjunta un PDF o imagen válida (máximo 3 MB)');
 await rate(ctx,'solicitud_uid',uid);
 const path=uid+'/'+crypto.randomUUID()+'.'+format[1],st=storageProof(ctx,path);
 const uploaded=await fetch(st.url,{method:'POST',headers:{...st.headers,'Content-Type':format[0],'x-upsert':'false'},body:bytes});
 if(!uploaded.ok)throw fail(502,'No se ha podido guardar el justificante');
 try{return out(await rpc(ctx,'solicitar',{p_user:uid,p_formato:formato,p_ref:path}))}
 catch(e){
  // No se elimina si el resultado de la inserción es incierto: evita borrar un justificante ya referenciado.
  // El fichero sigue privado; una futura tarea de mantenimiento cotejará huérfanos antes de eliminarlos.
  throw e;
 }
}
async function adminProof(ctx,uid,sid,download){
 if(!uuid(sid))throw fail(400,'Solicitud inválida');
 const r=await rpc(ctx,'adminprueba',{p_admin:uid,p_solicitud:sid});
 if(!r||!uuid(r.owner)||!r.ref.startsWith(r.owner+'/'))throw fail(404,'Justificante no encontrado');
 const st=storageProof(ctx,r.ref);const result=await fetch(st.url,{headers:st.headers});
 if(!result.ok)throw fail(404,'Justificante no encontrado');
 const data=await result.arrayBuffer();const found=mimeProof(data);
 if(!found)throw fail(400,'Justificante no válido');
 if(!download)return true;
 return new Response(data,{headers:{'Content-Type':found[0],'Content-Disposition':'attachment; filename="justificante-sas.'+found[1]+'"','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'}});
}
export async function onRequest(ctx){
 try{
 const req=ctx.request,u=new URL(req.url);
 // Conserva rutas exactas; no hay proxy de tabla, RPC o URL arbitraria.
 const prefix='/aulas/sas-c2/api/';if(!u.pathname.startsWith(prefix))return out({error:'Ruta no válida'},404);
 const p=u.pathname.slice(prefix.length),m=req.method;
 if(!['GET','POST'].includes(m))return out({error:'Método no admitido'},405);
 if(m==='POST'&&req.headers.has('origin')&&req.headers.get('origin')!==u.origin)return out({error:'Origen no autorizado'},403);
 if(p==='estado-servicio'&&m==='GET')return out({disponible:!PREPARACION&&ctx.env.AULA5_SAS_AUTH_READY==='1'&&ctx.env.AULA5_SAS_REQUESTS_READY==='1'&&typeof ctx.env.AULA5_SAS_PUBLIC_ORIGIN==='string'&&typeof ctx.env.AULA5_SAS_RATE_KEY==='string'&&ctx.env.AULA5_SAS_RATE_KEY.length>=32});
 if(m==='POST'&&['auth/otp','auth/verify-link'].includes(p))return await authPublic(ctx,req,u,p);
 const uid=await auth(ctx,req);
 if(p==='solicitud'&&m==='GET')return out(await rpc(ctx,'misolicitud',{p_user:uid}));
 if(p==='solicitud'&&m==='POST')return await requestAccess(ctx,req,uid);
 if(p==='admin/resumen'&&m==='GET')return out(await rpc(ctx,'adminresumen',{p_admin:uid}));
 if(p==='admin/lista'&&m==='GET')return out(await rpc(ctx,'adminlista',{p_admin:uid}));
 if(p==='admin/solicitudes'&&m==='GET')return out(await rpc(ctx,'adminsolicitudes',{p_admin:uid,p_estado:u.searchParams.get('estado')||''}));
 if(p.startsWith('admin/justificante/')&&m==='GET')return await adminProof(ctx,uid,p.slice('admin/justificante/'.length),true);
 if(p==='admin/prueba'&&m==='GET')return await adminProof(ctx,uid,u.searchParams.get('id'),true);
 if(p==='estado'&&m==='GET')return out(await rpc(ctx,'estado',{p_user:uid}));
 if(p==='home'&&m==='GET')return out(await rpc(ctx,'home',{p_user:uid}));
 if(p==='study'&&m==='GET'){const tema=Number(u.searchParams.get('tema')),page=Number(u.searchParams.get('page')||0);if(!int(tema,1,29)||!int(page,0,30))throw fail(400,'Tema o página no válidos');return out(await rpc(ctx,'study',{p_user:uid,p_tema:tema,p_page:page}))}
 if(p==='normas'&&m==='GET'){const tema=Number(u.searchParams.get('tema'));if(!int(tema,1,29))throw fail(400,'Tema no válido');return out(await rpc(ctx,'normas',{p_user:uid,p_tema:tema}))}
 if(m==='POST'){
  const v=await body(req);
  const adm=p.match(/^admin\/solicitudes\/([a-f0-9-]{36})\/(autorizar|rechazar)$/i);
  if(adm){if(PREPARACION||ctx.env.AULA5_SAS_REQUESTS_READY!=='1')throw fail(503,'Solicitudes todavía no habilitadas');if(adm[2]==='autorizar'){if(v.confirmado!==true)throw fail(400,'Confirma que has revisado el justificante');await adminProof(ctx,uid,adm[1],false);return out(await rpc(ctx,'adminaprobar',{p_admin:uid,p_solicitud:adm[1]}))}return out(await rpc(ctx,'adminrechazar',{p_admin:uid,p_solicitud:adm[1]}))}
  if(p==='admin/decision'){
   if(PREPARACION||ctx.env.AULA5_SAS_REQUESTS_READY!=='1')throw fail(503,'Solicitudes todavía no habilitadas');
   if(!uuid(v.id)||!['VERIFICADA','RECHAZADA'].includes(v.decision))throw fail(400,'Decisión inválida');
   if(v.decision==='VERIFICADA')await adminProof(ctx,uid,v.id,false);
   return out(await rpc(ctx,'verificar',{p_admin:uid,p_solicitud:v.id,p_decision:v.decision}));
  }
  if(p==='admin/revocar'){if(PREPARACION||ctx.env.AULA5_SAS_REQUESTS_READY!=='1')throw fail(503,'Solicitudes todavía no habilitadas');if(!uuid(v.id))throw fail(400,'Solicitud inválida');return out(await rpc(ctx,'revocar',{p_admin:uid,p_solicitud:v.id}));}
  if(p==='admin/activar'){
   if(PREPARACION||ctx.env.AULA5_SAS_REQUESTS_READY!=='1')throw fail(503,'Solicitudes todavía no habilitadas');
   if(!uuid(v.id))throw fail(400,'Solicitud inválida');
   await adminProof(ctx,uid,v.id,false);
   return out(await rpc(ctx,'activar',{p_admin:uid,p_solicitud:v.id}));
  }
  if(p==='start'){if(!['tema','aleatorio','simulacro','errores','marcadas','practica'].includes(v.mode)||v.mode!=='simulacro'&&![10,20,40,60].includes(v.count)||v.mode==='tema'&&!int(v.tema,1,29))throw fail(400,'Modalidad inválida');return out(await rpc(ctx,'start',{p_user:uid,p_mode:v.mode,p_count:v.mode==='simulacro'?0:v.count,p_tema:v.mode==='tema'?v.tema:0,p_reservas:v.reservas===true}))}
  if(p==='save'){if(!uuid(v.id)||!int(v.posicion,1,153)||!(v.respuesta===null||['A','B','C','D'].includes(v.respuesta)))throw fail(400,'Respuesta inválida');return out(await rpc(ctx,'save',{p_user:uid,p_intento:v.id,p_pos:v.posicion,p_respuesta:v.respuesta}))}
  if(p==='finish'){if(!uuid(v.id))throw fail(400,'Intento no válido');return out(await rpc(ctx,'finish',{p_user:uid,p_intento:v.id}))}
  if(p==='mark'){if(!safeId(v.id)||typeof v.marked!=='boolean')throw fail(400,'Marca inválida');return out(await rpc(ctx,'mark',{p_user:uid,p_id:v.id,p_marked:v.marked}))}
  if(p==='study/ficha-continue'){if(!safeId(v.id))throw fail(400,'Ficha no válida');return out(await rpc(ctx,'fichacontinue',{p_user:uid,p_id:v.id}))}
  if(p==='study/continue'){if(!safeId(v.id))throw fail(400,'Pregunta no válida');return out(await rpc(ctx,'continue',{p_user:uid,p_id:v.id}))}
 }
 return out({error:'Ruta no válida'},404);
 }catch(e){return out({error:e.status?e.message:'No se ha podido completar la operación.'},e.status||500)}
}
