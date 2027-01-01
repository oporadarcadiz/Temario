import { rutaDiaria } from '../../../lib/ruta-diaria.mjs';
const { practicaAuxRoute } = (() => {
/* Ficha 7, server-only scoring logic. Content is retrieved through the existing
   authenticated service-role request; this module includes no question keys. */
const enc=new TextEncoder(), dec=new TextDecoder();
const MAX_BODY=42000, GRACE=30_000;
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const safeString=(v,max)=>typeof v==='string'&&v.length<=max;
const normalizeFormula=s=>s.trim().replace(/\s+/g,'').toUpperCase();
const normNumber=s=>{const t=s.trim().replace(',','.');return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)?Number(t):NaN};
const publicCase=c=>({id:c.id,title:c.title,category:c.category,story:c.story,...(c.table?{table:c.table}:{}),items:c.items.map(({id,kind,prompt,options})=>({id,kind,prompt,...(options?{options}:{})}))});
function validateBank(b){
  if(b?.version!==1||b?.aula!==3||!Array.isArray(b.cases)||b.cases.length<4||b.cases.length>40) return false;
  const ids=new Set(),caseIds=new Set();
  for(const c of b.cases){
    if(!safeString(c?.id,40)||caseIds.has(c.id)||!safeString(c.title,200)||!['administrativa','informatica'].includes(c.category)||!safeString(c.story,3000)||!Array.isArray(c.items)||c.items.length<5||c.items.length>20)return false;
    caseIds.add(c.id);
    if(c.table&&(!Array.isArray(c.table.headers)||c.table.headers.length>10||!Array.isArray(c.table.rows)||c.table.rows.length>40||c.table.rows.some(row=>!Array.isArray(row)||row.length!==c.table.headers.length||row.some(v=>!safeString(v,100)))||c.table.headers.some(v=>!safeString(v,100))))return false;
    for(const x of c.items){
      if(!safeString(x?.id,40)||ids.has(x.id)||!safeString(x.prompt,1500)||!x.source||!safeString(x.source.ref,250)||!safeString(x.source.url,500)||x.source.url&&!/^https:\/\//.test(x.source.url))return false;
      ids.add(x.id);
      if(x.kind==='test'){
        if(!Array.isArray(x.options)||x.options.length!==4||new Set(x.options).size!==4||x.options.some(s=>!safeString(s,500))||!Number.isInteger(x.key)||x.key<0||x.key>=4||!safeString(x.why,2000))return false;
      }else if(['number','formula','text'].includes(x.kind)){
        if(!Array.isArray(x.key)||!x.key.length||x.key.length>20||x.key.some(s=>!safeString(s,500))||!safeString(x.why,2000))return false;
      }else if(x.kind==='writing'){
        if(!safeString(x.model,2500)||!Array.isArray(x.rubric)||x.rubric.length<3||x.rubric.some(s=>!safeString(s,250)))return false;
      }else return false;
    }
  }
  return b.cases.some(c=>c.category==='administrativa')&&b.cases.some(c=>c.category==='informatica');
}
function assess(cases,answers,err){
  if(!answers||typeof answers!=='object'||Array.isArray(answers)||Object.getPrototypeOf(answers)!==Object.prototype)throw err(400,'RESPUESTA_INVALIDA','Respuestas inválidas.');
  const allowed=new Map(cases.flatMap(c=>c.items.map(x=>[x.id,x])));
  for(const [id,value] of Object.entries(answers)){
    const x=allowed.get(id);
    if(!x||!(x.kind==='test'?Number.isInteger(value)&&value>=0&&value<=3:safeString(value,x.kind==='writing'?2200:240)))throw err(400,'RESPUESTA_INVALIDA','Hay una respuesta no válida.');
  }
  let correct=0,objective=0,unanswered=0,writing=0;
  const result=cases.map(c=>({id:c.id,title:c.title,items:c.items.map(x=>{
    const v=answers[x.id], blank=v===undefined||typeof v==='string'&&!v.trim();
    const common={id:x.id,prompt:x.prompt,kind:x.kind,source:x.source,response:blank?null:v};
    if(x.kind==='writing'){writing++;return {...common,model:x.model,rubric:x.rubric};}
    objective++;
    if(blank)unanswered++;
    const hit=!blank&&(x.kind==='test'?v===x.key:x.kind==='number'?x.key.some(k=>Number.isFinite(normNumber(v))&&normNumber(v)===normNumber(k)):x.kind==='formula'?x.key.some(k=>normalizeFormula(v)===normalizeFormula(k)):x.key.some(k=>String(v).trim().toLowerCase()===k.trim().toLowerCase()));
    if(hit)correct++;
    return {...common,hit,blank,solution:x.kind==='test'?x.options[x.key]:x.key[0],...(x.kind==='test'?{chosen:blank?null:x.options[v]}:{}),why:x.why};
  })}));
  return {score:Math.round(1000*correct/objective)/100,passed:correct*2>=objective,correct,objective,unanswered,writing,result};
}
async function keyFor(secret){
  return crypto.subtle.importKey('raw',enc.encode('oporadarcadiz:aux-c2-practicos:v1:'+secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function sign(secret,obj){
  const payload=b64(enc.encode(JSON.stringify(obj)));
  const sig=await crypto.subtle.sign('HMAC',await keyFor(secret),enc.encode(payload));
  return payload+'.'+b64(new Uint8Array(sig));
}
async function parse(secret,token,err){
  try{
    if(!safeString(token,2500))throw Error();
    const parts=token.split('.'); if(parts.length!==2)throw Error();
    if(!await crypto.subtle.verify('HMAC',await keyFor(secret),un64(parts[1]),enc.encode(parts[0])))throw Error();
    return JSON.parse(dec.decode(un64(parts[0])));
  }catch{throw err(400,'INTENTO_INVALIDO','El intento no es válido. Inicia otro.');}
}
async function body(req,err){
  try{const reader=req.body.getReader(), chunks=[];let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY){await reader.cancel();throw Error();}chunks.push(value);}const buf=new Uint8Array(total);let offset=0;for(const chunk of chunks){buf.set(chunk,offset);offset+=chunk.byteLength;}return JSON.parse(dec.decode(buf));}
  catch{throw err(400,'SOLICITUD_INVALIDA','La solicitud no tiene un formato válido.');}
}
function select(arr){const n=new Uint32Array(1);crypto.getRandomValues(n);return arr[n[0]%arr.length];}
async function practicaAuxRoute({req,p,u,secret,bank,ok,err,now=()=>Date.now()}){
  if(!secret||!validateBank(bank))throw err(503,'PRACTICOS_NO_DISPONIBLES','Los supuestos prácticos no están disponibles todavía.');
  const method=req.method;
  if(p==='/aula/practicos/catalogo'&&method==='GET'){
    return ok({version:bank.version,cases:bank.cases.map(c=>({id:c.id,title:c.title,category:c.category,objective:c.items.filter(x=>x.kind!=='writing').length,writing:c.items.filter(x=>x.kind==='writing').length}))});
  }
  if(p==='/aula/practicos/iniciar'&&method==='POST'){
    const b=await body(req,err);let cases,duration;
    if(b?.mode==='completo'){
      cases=['administrativa','informatica'].map(cat=>select(bank.cases.filter(c=>c.category===cat)));duration=60;
    }else if(b?.mode==='caso'){
      const c=bank.cases.find(x=>x.id===b.caseId);if(!c)throw err(400,'CASO_INVALIDO','Elige un caso disponible.');
      cases=[c];duration=30;
    }else throw err(400,'MODO_INVALIDO','Elige una modalidad.');
    const issued=now(),exp=issued+duration*60_000;
    const token=await sign(secret,{uid:u.userId,version:bank.version,caseIds:cases.map(x=>x.id),issued,exp,nonce:crypto.randomUUID()});
    return ok({attempt:{token,expiraAt:new Date(exp).toISOString(),duration,cases:cases.map(publicCase)},servidorAt:new Date(issued).toISOString()});
  }
  if(p==='/aula/practicos/corregir'&&method==='POST'){
    const b=await body(req,err),token=await parse(secret,b?.token,err);
    if(token.uid!==u.userId)throw err(403,'NO_AUTORIZADO','Este intento corresponde a otra cuenta.');
    if(token.version!==bank.version||!Array.isArray(token.caseIds)||token.caseIds.length<1||token.caseIds.length>2||!Number.isFinite(token.exp)||!Number.isFinite(token.issued)||token.exp-token.issued>3_600_000)throw err(409,'INTENTO_ACTUALIZADO','El catálogo ha cambiado; comienza un nuevo intento.');
    if(now()>token.exp+GRACE)throw err(409,'TIEMPO_AGOTADO','No se ha entregado a tiempo. Inicia otro intento.');
    const cases=token.caseIds.map(id=>bank.cases.find(c=>c.id===id));if(cases.some(x=>!x))throw err(409,'INTENTO_ACTUALIZADO','El catálogo ha cambiado.');
    return ok({grading:assess(cases,b.answers,err),version:bank.version});
  }
  throw err(404,'NO_ENCONTRADO','Ruta no encontrada.');
}

return { practicaAuxRoute };
})();
/* OpoRadarCádiz · Aula 3 · backend Cloudflare Pages.
   Única fuente de datos: Supabase (auth.users + aula3_*).
   El banco privado NO está en este repositorio público: vive en la tabla
   protegida aula3_banco_preguntas y solo es legible con service_role.
   Las claves de corrección NUNCA salen del servidor antes de finalizar. */

const JSONH = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const ok = (data, status = 200) => new Response(JSON.stringify({ ok: true, ...data }), { status, headers: JSONH });
const bad = (status, code, message) => new Response(JSON.stringify({ ok: false, error: { code, message } }), { status, headers: JSONH });
const err = (status, code, message) => Object.assign(new Error(message), { status, code, publicMessage: message });
const env = (ctx, n) => (ctx.env && ctx.env[n]) || '';
const BEARER = (req) => (String(req.headers.get('Authorization') || '').match(/^Bearer\s+(.+)$/i) || [])[1]?.trim() || '';

async function sb(ctx, method, table, { query = '', body, prefer } = {}) {
  const url = env(ctx, 'SUPABASE_URL').replace(/\/+$/, '');
  const key = env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw err(503, 'BACKEND_NO_CONFIGURADO', 'El servicio no está configurado todavía. Contacta con OpoRadarCádiz.');
  const headers = { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${url}/rest/v1/${table}${query}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) {
    console.error('[aula3] Supabase', method, table, res.status);
    throw err(502, 'BACKEND_NO_DISPONIBLE', 'No se ha podido completar la operación. Inténtalo de nuevo.');
  }
  return data;
}
async function sbAll(ctx,table,query){
  const out=[];
  for(let offset=0;offset<3000;offset+=1000){
    const page=await sb(ctx,'GET',table,{query:query+'&limit=1000&offset='+offset});
    if(!Array.isArray(page)) throw err(502,'BACKEND_NO_DISPONIBLE','No se han podido recuperar los datos.');
    out.push(...page);if(page.length<1000)break;
  }
  return out;
}

async function sbRpc(ctx, fn, body) {
  const url = env(ctx, 'SUPABASE_URL').replace(/\/+$/, '');
  const key = env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw err(503, 'BACKEND_NO_CONFIGURADO', 'El servicio no está configurado todavía. Contacta con OpoRadarCádiz.');
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) {
    const e = err(res.status === 404 ? 404 : 502, 'BACKEND_NO_DISPONIBLE', 'No se ha podido completar la operación. Inténtalo de nuevo.');
    e.rpcStatus = res.status; e.rpcData = data;
    throw e;
  }
  return data;
}

// Rate limit durable entre instancias de Cloudflare. Solo se conserva
// un seudónimo HMAC; no se guarda el email, la IP ni el token.
async function consumirLimite(ctx, clase, sujeto, coste = 1) {
  const authLimit=['otp_ip','otp_email','verify_ip'].includes(clase);
  const clave = env(ctx, authLimit?'AULA2_RATE_LIMIT_KEY':'AULA3_RATE_LIMIT_KEY') || env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
  if (!clave) throw err(503,'LIMITE_NO_DISPONIBLE','No se puede comprobar el límite temporal. Inténtalo más tarde.');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',enc.encode(clave),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('oporadarcadiz:'+(authLimit?'aula2':'aula3')+':rate:v1:'+clase+':'+sujeto)));
  const hash = [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
  let result;
  try { result = await sbRpc(ctx,authLimit?'aula2_consumir_limite':'aula3_consumir_limite',{p_clase:clase,p_sujeto:hash,p_coste:coste}); }
  catch (_) { throw err(503,'LIMITE_NO_DISPONIBLE','No se puede comprobar el límite temporal. Inténtalo más tarde.'); }
  const fila=Array.isArray(result) && result.length===1 ? result[0] : null;
  if (!fila || typeof fila.permitido!=='boolean') throw err(503,'LIMITE_NO_DISPONIBLE','No se puede comprobar el límite temporal. Inténtalo más tarde.');
  if (!fila.permitido) {
    const seconds=Math.max(1,Math.min(3600,Number(fila.reintentar_en)||60));
    const msg=clase.startsWith('test_')?'Has iniciado muchas preguntas en poco tiempo. Puedes continuar el test que tienes abierto. Intenta iniciar otro más tarde.':'Has realizado muchas solicitudes seguidas. Espera unos minutos y vuelve a intentarlo.';
    throw Object.assign(err(429,'LIMITE_TEMPORAL',msg),{retryAfter:Math.ceil(seconds)});
  }
}
function ipCloudflare(req) {
  // Cabecera de Cloudflare. No aceptar X-Forwarded-For suministrada por el comprador.
  const ip=String(req.headers.get('CF-Connecting-IP')||'').trim().toLowerCase();
  return ip && ip.length<=45 && /^[0-9a-f:.]+$/.test(ip) ? ip : '';
}

async function authUser(ctx, req) {
  const token = BEARER(req);
  if (!token) throw err(401, 'SESION_NO_VALIDA', 'Inicia sesión con el enlace de acceso para continuar.');
  const url = env(ctx, 'SUPABASE_URL').replace(/\/+$/, '');
  const anon = env(ctx, 'SUPABASE_ANON_KEY') || env(ctx, 'SUPABASE_PUBLISHABLE_KEY') || env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (!res.ok) throw err(401, 'SESION_NO_VALIDA', 'Tu sesión ha caducado. Vuelve a entrar.');
  const data = await res.json();
  if (!data?.id) throw err(401, 'SESION_NO_VALIDA', 'Tu sesión no es válida.');
  return { userId: data.id, email: data.email || '' };
}

async function requireActiva(ctx, req) {
  const user = await authUser(ctx, req);
  const rows = await sb(ctx, 'GET', 'aula3_autorizacion', { query: `?select=user_id,estado&user_id=eq.${encodeURIComponent(user.userId)}&limit=1` });
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].estado !== 'ACTIVA') {
    throw err(403, 'NO_AUTORIZADO', 'Tu cuenta no tiene acceso activo a Aula 3.');
  }
  return user;
}

// Los 60 días son exclusivamente informativos: no conceden ni quitan acceso.
// El usuario se identifica por su sesión validada, nunca por un parámetro.
async function leerTrialInformativo(ctx,user) {
  try {
    const admins=await sb(ctx,'GET','aula2_administrador',{query:`?select=user_id&user_id=eq.${safeUser(user)}&limit=1`});
    if(!Array.isArray(admins) || admins.length) return null;
    const rows=await sb(ctx,'GET','aula3_trial_access',{query:`?select=activation_at,trial_end&user_id=eq.${safeUser(user)}&limit=1`});
    if(!Array.isArray(rows) || rows.length!==1) return null;
    const start=new Date(rows[0].activation_at), end=new Date(rows[0].trial_end);
    if(!Number.isFinite(start.getTime()) || end.getTime()-start.getTime()!==60*24*60*60*1000 || start.getTime()>Date.now()) return null;
    return {activation_at:start.toISOString(),trial_end:end.toISOString(),
      estado:Date.now()<end.getTime()?'INCLUIDO':'PRORROGADO',
      renovacion_voluntaria:true,pagos_disponibles:false};
  } catch {
    // Una incidencia de lectura nunca bloquea los derechos adquiridos.
    return null;
  }
}
async function requireAdmin(ctx, req) {
  const user = await authUser(ctx, req);
  const rows = await sb(ctx, 'GET', 'aula2_administrador', { query: `?select=user_id&user_id=eq.${encodeURIComponent(user.userId)}&limit=1` });
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw err(403, 'ADMIN_REQUERIDO', 'No tienes permisos para realizar esta operación.');
  }
  return user;
}
function normalizarPedido(v) {
  return String(v || '').trim().toUpperCase().replace(/[\s-]+/g, '');
}
function pedidoValido(v) {
  const n = normalizarPedido(v);
  // Amazon ES suele ser 3-7-7 dígitos; admitimos formato amplio pero realista.
  return /^\d{3}-\d{7}-\d{7}$/.test(String(v || '').trim()) || /^\d{10,20}$/.test(n) || /^[A-Z0-9]{8,30}$/.test(n);
}
function safeText(v, max = 200) {
  return String(v || '').trim().slice(0, max);
}
const safeUser = (u) => encodeURIComponent(u.userId);

// Magic bytes, independent of browser-declared MIME. This is format
// identification, not a full parser or antivirus scan.
function detectarMimeJustificante(bin) {
  if (!bin || bin.length < 64 || bin.length > 3 * 1024 * 1024) return null;
  const match = (offset, ...bytes) => bytes.every((value,i)=>bin[offset+i]===value);
  if (match(0,0x25,0x50,0x44,0x46,0x2d)) return 'application/pdf';
  if (match(0,0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a)) return 'image/png';
  if (match(0,0xff,0xd8,0xff)) return 'image/jpeg';
  if (match(0,0x52,0x49,0x46,0x46) && match(8,0x57,0x45,0x42,0x50)) return 'image/webp';
  return null;
}
const extensionJustificante = mime => ({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[mime];
function rutaJustificanteValida(ruta, userId) {
  return typeof ruta==='string' && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$/i.test(ruta) && (!userId || ruta.split('/')[0]===userId);
}
async function recuperarJustificante(ctx,ruta,{soloExiste=false}={}) {
  if (!rutaJustificanteValida(ruta)) throw err(502,'JUSTIFICANTE_NO_VALIDO','No se pudo verificar el justificante.');
  const url = env(ctx,'SUPABASE_URL').replace(/\/+$/,'');
  const key = env(ctx,'SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(`${url}/storage/v1/object/aula3-justificantes/${ruta}`, {headers:{apikey:key,Authorization:`Bearer ${key}`}});
  if (!res.ok) {
    if (res.status===404) return null;
    const d=await res.json().catch(()=>null);
    if (res.status===400 && String(d?.statusCode)==='404') return null;
    throw err(503,'JUSTIFICANTE_NO_VERIFICADO','No se pudo verificar el justificante. Inténtalo de nuevo.');
  }
  if (soloExiste) { await res.body?.cancel().catch(()=>{}); return true; }
  const max=3*1024*1024, size=Number(res.headers.get('Content-Length')||0);
  if (size>max || !res.body) { await res.body?.cancel().catch(()=>{}); throw err(415,'JUSTIFICANTE_NO_VALIDO','El contenido almacenado no tiene el formato esperado.'); }
  const reader=res.body.getReader(), chunks=[]; let total=0;
  try {
    for (;;) {
      const {done,value}=await reader.read(); if(done)break;
      total+=value.length;
      if(total>max) { await reader.cancel(); throw err(415,'JUSTIFICANTE_NO_VALIDO','El justificante almacenado supera el tamaño permitido.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes=new Uint8Array(total); let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const mime=detectarMimeJustificante(bytes);
  if(!mime || extensionJustificante(mime)!==ruta.split('.').pop()) throw err(415,'JUSTIFICANTE_NO_VALIDO','El contenido almacenado no tiene el formato esperado.');
  return {bytes,mime};
}
async function justificanteExiste(ctx,ruta) {return Boolean(await recuperarJustificante(ctx,ruta,{soloExiste:true}));}
async function protegerAdministrador(ctx,userId) {
  const rows=await sb(ctx,'GET','aula2_administrador',{query:`?select=user_id&user_id=eq.${encodeURIComponent(userId)}&limit=1`});
  if (!Array.isArray(rows)) throw err(503,'ADMIN_NO_VERIFICADO','No se pudo verificar el perfil.');
  if (rows.length) throw err(409,'ADMIN_NO_REVOCABLE','No se puede revocar una cuenta administradora.');
}

/* ---- Banco privado: se lee SOLO desde Supabase con service_role ---- */
let CATALOGO = [];
let POR_ID = new Map();
let BANCO_CACHE = null;

async function cargarBanco(ctx) {
  const url = env(ctx, 'SUPABASE_URL').replace(/\/+$/, '');
  if (BANCO_CACHE && BANCO_CACHE.url === url && Date.now() - BANCO_CACHE.at < 5 * 60 * 1000) {
    CATALOGO = BANCO_CACHE.rows;
    POR_ID = BANCO_CACHE.map;
    return;
  }
  const filas = [];
  for (let offset = 0; ; offset += 1000) {
    const pagina = await sb(ctx, 'GET', 'aula3_banco_preguntas', {
      query: `?select=*&estado=eq.APROBADA&order=id.asc&limit=1000&offset=${offset}`
    });
    if (!Array.isArray(pagina) || pagina.length === 0) break;
    filas.push(...pagina);
    if (pagina.length < 1000) break;
  }
  if (!Number.isSafeInteger(Number(env(ctx,'AULA3_BANK_COUNT'))) || Number(env(ctx,'AULA3_BANK_COUNT'))<60 || filas.length!==Number(env(ctx,'AULA3_BANK_COUNT')) || new Set(filas.map(q=>q.id)).size!==filas.length || filas.some(q=>!/^AUX-[A-Za-z0-9._-]+$/.test(q.id)||!Number.isInteger(q.tema_id)||q.tema_id<1||q.tema_id>24||![q.a,q.b,q.c].every(v=>typeof v==='string'&&v.trim())||typeof q.d!=='string'||!['A','B','C','D'].includes(q.correcta)||(q.correcta==='D'&&!q.d.trim()))) {
    throw err(503, 'BANCO_NO_DISPONIBLE', 'El banco definitivo de preguntas aprobadas no está disponible en el servidor.');
  }
  CATALOGO = filas.map((q) => ({
    ...q,
    tema_id: Number(q.tema_id) || 0,
    correcta: String(q.correcta || '').toUpperCase().trim(),
    origen_norm: String(q.origen)==='OFICIAL_DEFINITIVA' ? 'EXAMEN_OFICIAL' : (String(q.origen)||'DOCUMENTAL_PENDIENTE')
  }));
  POR_ID = new Map(CATALOGO.map((q) => [q.id, q]));
  BANCO_CACHE = { url, at: Date.now(), rows: CATALOGO, map: POR_ID };
}
const indexLetra = (letra) => ({ A: 0, B: 1, C: 2, D: 3 })[String(letra || '').toUpperCase()];
const opcionesDe = (q) => [q.a, q.b, q.c, q.d].filter((v) => String(v || '').trim() !== '');
// Solo enlaces públicos de normativa. Nunca rutas de almacenamiento ni adjuntos internos.
function enlacePublico(raw, normativa = false) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    const h = u.hostname.toLowerCase();
    if (['drive.google.com','docs.google.com','storage.googleapis.com'].includes(h)
        || h.endsWith('.supabase.co') || h.endsWith('.pages.dev')
        || [...u.searchParams.keys()].some(k=>/token|apikey|signature|secret|password|credential|auth|^key$/i.test(k))) return '';
    if (normativa && !['boe.es','www.boe.es','juntadeandalucia.es','www.juntadeandalucia.es','eur-lex.europa.eu','www.bopcadiz.es','bopcadiz.es','dipucadiz.es','www.dipucadiz.es','help.libreoffice.org','support.microsoft.com'].includes(h)) return '';
    return u.href;
  } catch (_) { return ''; }
}
function vista(q, conClave = false) {
  const base = {
    id: q.id, idPregunta: q.id, pregunta_uid: q.id,
    numero: q.ref, ref: q.ref,
    temaId: q.tema_id, tema_id: q.tema_id, temaNombre: q.tema, tema: q.tema,
    enunciado: q.pregunta, pregunta: q.pregunta,
    opciones: opcionesDe(q), organismo: q.organismo,
    origen: q.origen === 'OFICIAL_DEFINITIVA'?'EXAMEN_OFICIAL':q.origen||'DOCUMENTAL_PENDIENTE'
  };
  return conClave ? { ...base, respuesta: indexLetra(q.correcta), letraCorrecta: q.correcta, fuente:enlacePublico(q.fuente), plantilla:enlacePublico(q.plantilla), fuenteUrl:enlacePublico(q.fuente), plantillaUrl:enlacePublico(q.plantilla) } : base;
}
function barajar(a) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }
function esABCDValida(q) {
  const ops = [q.a,q.b,q.c,q.d].map(v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('es'));
  return ops.every(Boolean) && new Set(ops).size===4 && /^[ABCD]$/.test(String(q.correcta??'').trim().toUpperCase());
}
function seleccionar({ temas = [], cantidad = 10, procedencia = 'AMBAS', evitar = false, vistos = new Set(), equilibrada = true, soloABCD = false }) {
  let pool = CATALOGO.slice(); if(soloABCD) pool=pool.filter(esABCDValida);
  if (temas.length) { const s = new Set(temas.map(Number)); pool = pool.filter((q) => s.has(q.tema_id)); }
  if (procedencia === 'EXAMEN_OFICIAL') pool = pool.filter((q) => q.origen_norm === 'EXAMEN_OFICIAL');
  if (procedencia === 'CREACION_PROPIA') pool = pool.filter((q) => q.origen_norm !== 'EXAMEN_OFICIAL');
  let frescas = evitar ? pool.filter((q) => !vistos.has(q.id)) : pool.slice();
  if (frescas.length < cantidad) frescas = pool.slice();
  if (equilibrada && new Set(frescas.map(q=>q.tema_id)).size > 1) {
    const grupos = new Map();
    for (const q of barajar(frescas)) { if (!grupos.has(q.tema_id)) grupos.set(q.tema_id, []); grupos.get(q.tema_id).push(q); }
    const out = [];
    while (out.length < cantidad && grupos.size) {
      let avance = false;
      for (const [k, v] of grupos) { if (!v.length) continue; out.push(v.pop()); avance = true; if (out.length >= cantidad) break; }
      if (!avance) break;
    }
    if (out.length < cantidad) for (const q of barajar(frescas)) { if (!out.includes(q)) out.push(q); if (out.length >= cantidad) break; }
    return barajar(out).slice(0, cantidad);
  }
  return barajar(frescas).slice(0, cantidad);
}

/* ---- Sesiones y corrección ---- */
const getSesion = (ctx, u, id) => sb(ctx, 'GET', 'aula3_test_sesion', { query: `?select=*&id=eq.${encodeURIComponent(id)}&user_id=eq.${safeUser(u)}&limit=1` }).then((r) => r?.[0] || null);
const getIntentos = (ctx, u, id) => sb(ctx, 'GET', 'aula3_test_intento', { query: `?select=*&sesion_id=eq.${encodeURIComponent(id)}&user_id=eq.${safeUser(u)}&order=respondida_en.asc` });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function versionBody(b) {
  if(!Number.isSafeInteger(b.version)||b.version<1)throw err(400,'VERSION_REQUERIDA','Recarga la sesión antes de continuar.');
  return b.version;
}
function respuestaLetra(v) {
  if(v===null||v===undefined||v==='')return null;
  if(Number.isInteger(v)&&v>=0&&v<=3)return ['A','B','C','D'][v];
  if(typeof v==='string'&&/^[ABCD]$/i.test(v))return v.toUpperCase();
  throw err(400,'OPCION_NO_VALIDA','Selecciona una respuesta válida.');
}
function preguntaSnapshot(s, uid) {
  const q=s.snapshot?.[uid];
  if(!q||q.id!==uid)throw err(503,'SNAPSHOT_NO_DISPONIBLE','No se puede recuperar la versión guardada de la pregunta.');
  return q;
}
function snapshotExp(s, ids) {
  return new Map(ids.flatMap(uid=>{const exp=preguntaSnapshot(s,uid).explicacion_obj;return exp?[[uid,exp]]:[]}));
}
async function rpcAtom(ctx,fn,body) {
  try{return await sbRpc(ctx,'aula3_'+fn,body)}
  catch(e) {
    const code=String(e.rpcData?.message||'').trim();
    const known={
      NO_AUTORIZADO:[403,'Tu cuenta ya no tiene acceso activo.'],
      SESION_NO_ENCONTRADA:[404,'Sesión no encontrada.'],
      VERSION_CONFLICTO:[409,'La sesión ha cambiado en otra pestaña. Reanuda antes de continuar.'],
      SESION_NO_ACTIVA:[409,'La sesión ya no está en curso.'],
      TIEMPO_AGOTADO:[409,'El tiempo del simulacro ha terminado.'],
      PREGUNTA_NO_VALIDA:[400,'La pregunta no corresponde a esta sesión.'],
      OPCION_NO_VALIDA:[400,'La respuesta no corresponde a la pregunta.'],
      SOLICITUD_NO_VALIDA:[400,'Solicitud de sesión no válida.'],
      REQUEST_NO_VALIDO:[400,'Solicitud de sesión no válida.'], SESION_INVALIDA:[400,'La configuración de sesión no es válida.'], SIMULACRO_INVALIDO:[400,'La configuración de simulacro no es válida.'], CURSOR_NO_VALIDO:[400,'Posición no válida.'], INTENTO_YA_REGISTRADO:[409,'Ya hay una respuesta corregida. Reanuda antes de continuar.'], BANCO_NO_DISPONIBLE:[503,'El banco aprobado no está disponible.'], RESPUESTAS_INVALIDAS:[400,'Formato de respuestas inválido.'], CIERRE_INCOMPLETO:[503,'No se ha podido confirmar el cierre.'],
      RESPUESTA_YA_REGISTRADA:[409,'La respuesta ya está corregida. Reanuda el test.']
    };
    if(known[code])throw err(known[code][0],code,known[code][1]);
    throw e;
  }
}
function commonArgs(u,s,b) {return {p_user_id:u.userId,p_sesion_id:s.id,p_version:versionBody(b)}}
async function guardarAtom(ctx,u,s,b,uid) {
  return rpcAtom(ctx,'guardar_sesion_atomica',{...commonArgs(u,s,b),p_pregunta_uid:uid,p_respuesta:respuestaLetra(b.opcion),p_cursor:Number.isSafeInteger(b.cursor)?b.cursor:null});
}
async function guiadoAtom(ctx,u,s,b,uid) {
  return rpcAtom(ctx,'responder_guiado_atomico',{...commonArgs(u,s,b),p_pregunta_uid:uid,p_respuesta:respuestaLetra(b.opcion)});
}

function resumenDe(intentos) {
  let aciertos = 0, errores = 0, blancos = 0;
  for (const i of intentos) { if (i.resultado === 'ACIERTO') aciertos++; else if (i.resultado === 'ERROR') errores++; else blancos++; }
  const total = intentos.length;
  return { total, aciertos, errores, fallos: errores, blancos, puntuacion: total ? Number((100 * aciertos / total).toFixed(2)) : 0, nota: total ? Number((10 * aciertos / total).toFixed(2)) : 0, notaSobre10: total ? Number((10 * aciertos / total).toFixed(2)) : 0 };
}

function ejercicioAux(s){const temas=[...(s.temas||[])].sort((a,b)=>a-b);for(const [e,first,n] of [['primero',1,24],['segundo',11,14]])if(temas.length===n&&temas.every((v,i)=>v===first+i))return e;throw err(503,'SIMULACRO_INVALIDO','Temario del simulacro no válido.');}
function resumenSesion(s,intentos){if(s.modo!=='simulacro')return resumenDe(intentos);const ids=s.preguntas_uid||[],n=ids.length,ejercicio=ejercicioAux(s),full=n===60;const m=new Map(intentos.map(x=>[x.pregunta_uid,x]));if(![20,40,60].includes(n)||new Set(ids).size!==n||intentos.length!==n||m.size!==n||ids.some(x=>!m.has(x)))throw err(502,'CIERRE_INCOMPLETO','No se han guardado todos los intentos.');const scored=ids.slice(0,full?50:n).map(id=>m.get(id));if(scored.some(x=>!['ACIERTO','ERROR','BLANCO'].includes(x.resultado)))throw err(502,'CIERRE_INCOMPLETO','No se han guardado todos los intentos.');const r=resumenDe(scored),puntosAux=Math.max(0,200*r.aciertos-75*r.errores)/1000;return {...r,nota:puntosAux,notaSobre10:puntosAux,puntosAux,maximoAux:r.total*.2,aptoAux:full?puntosAux>=5:null,ejercicio,reservas:full?10:0,reservasUsadas:0};}
function detalleSesion(s,intentos,explicaciones){const d=detalleDe(s,intentos,explicaciones); if(s.modo!=='simulacro')return d;const m=new Map(d.map(x=>[x.id,x]));return (s.preguntas_uid||[]).map((id,i)=>({...m.get(id),reserva:i>=50}));}

async function explicacionesPorUid(ctx, uids) {
  const ids = [...new Set((uids || []).map(String).filter(Boolean))];
  const out = new Map();
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80);
    const inList = '(' + chunk.map((id) => `"${id.replace(/[^A-Za-z0-9._-]/g, '')}"`).join(',') + ')';
    try {
      const filas = await sb(ctx, 'GET', 'aula3_explicaciones_f1', {
        query: `?select=pregunta_uid,explicacion,referencia_normativa,url_oficial,estado&pregunta_uid=in.${encodeURIComponent(inList)}&estado=in.(VALIDADA,APROBADA)`
      });
      for (const f of filas || []) out.set(String(f.pregunta_uid), f);
    } catch (_) { console.error('[aula3] explicaciones no disponibles'); }
  }
  return out;
}

async function abandonarSesion(ctx,u,s,b) {
  const a=await rpcAtom(ctx,'abandonar_sesion_atomica',commonArgs(u,s,b));
  return ok({estado:'ABANDONADA',abandonada:true,version:a.session.version});
}
async function finalizar(ctx,u,s,b) {
  const raw=b.respuestas;
  if(s.modo==='simulacro'&&raw!=null)throw err(400,'SIMULACRO_INVALIDO','El simulacro solo corrige las respuestas ya guardadas.');
  if(raw!=null&&(typeof raw!=='object'||Array.isArray(raw)))throw err(400,'OPCION_NO_VALIDA','Formato de respuestas inválido.');
  const respuestas=raw==null?null:Object.fromEntries(Object.entries(raw).map(([uid,v])=>[uid,respuestaLetra(v)]));
  const result=await rpcAtom(ctx,'finalizar_sesion_atomica',{...commonArgs(u,s,b),p_respuestas:respuestas});
  if(!result?.session||!Array.isArray(result.intentos))throw err(502,'CIERRE_INCOMPLETO','No se ha podido confirmar la corrección.');
  return result;
}

function detalleDe(s,intentos, explicaciones = new Map()) {
  return intentos.map((it) => {
    const q = preguntaSnapshot(s,it.pregunta_uid);
    const elegida = indexLetra(it.respuesta);
    const exp = explicaciones.get(it.pregunta_uid);
    return {
      ...vista(q, true), opcion: elegida, respuesta: indexLetra(q.correcta), resultado: it.resultado,
      elegida: it.respuesta, letraCorrecta: q.correcta, esCorrecta: it.resultado === 'ACIERTO',
      explicacion: exp?.explicacion || '',
      explicacionEstado: exp ? (exp.estado || 'VALIDADA') : 'PENDIENTE',
      referenciaNormativa: exp?.referencia_normativa || '',urlOficial:enlacePublico(exp?.url_oficial,true)
    };
  }).filter(Boolean);
}

/* ---- Formatos de respuesta compatibles con las seis fichas ---- */
function sesionAula(s, { final = false } = {}) {
  const uids = s.preguntas_uid || [];
  const preguntas = uids.map((id) => preguntaSnapshot(s,id)).map((q) => vista(q, final));
  const base = {
    id: s.id, estado: final ? 'FINALIZADA' : s.estado !== 'EN_CURSO' ? s.estado : 'ABIERTA',
    modo: s.modo === 'test_aleatorio' ? 'test' : s.modo,
    modoCorreccion: s.modo_correccion,
    cantidad: uids.length, total: uids.length,
    creadaEn: s.creada_en, creada_en: s.creada_en,
    finalizadoAt: s.finalizada_en, finalizada_en: s.finalizada_en,
    preguntas, version:s.version, borrador:Object.fromEntries(Object.entries(s.borrador||{}).map(([id,v])=>[id,indexLetra(v)??v]))
  };
  if (s.expira_en) base.expiraAt = s.expira_en;
  if(s.modo==='simulacro'){base.ejercicio=ejercicioAux(s);base.preguntas=base.preguntas.map((q,i)=>({...q,reserva:i>=50}));}
  if (final) Object.assign(base, s.resumen || {}, { resumen: s.resumen || {} });
  return base;
}
function sesionF1(s, intentos = []) {
  const uids = s.preguntas_uid || [];
  const respondidas = new Map(intentos.map((i) => [i.pregunta_uid, i]));
  const preguntas = uids.map((id) => {
    const q = preguntaSnapshot(s,id);
    const it = respondidas.get(id);
    return { ...vista(q, Boolean(it) && (s.modo_correccion === 'GUIADO' || s.estado === 'FINALIZADA')), idPregunta: id, opciones: ['A', 'B', 'C', 'D'].map((letra, i) => ({ letra, texto: [q.a, q.b, q.c, q.d][i] })).filter(o => String(o.texto || '').trim() !== ''), procedenciaLabel: ({OFICIAL_DEFINITIVA:'Examen · clave definitiva',OFICIAL_PROVISIONAL:'Examen · clave no definitiva',ADAPTACION_EDITORIAL:'Adaptación editorial',CLAVE_EDITORIAL_PENDIENTE:'Clave editorial',DOCUMENTAL_PENDIENTE:'Fuente documental pendiente',CREACION_PROPIA:'Elaboración propia'})[q.origen]||'Editorial', esOficial: q.origen_norm === 'EXAMEN_OFICIAL', opcion: it ? it.respuesta : (s.estado === 'EN_CURSO' && s.modo_correccion === 'EXAMEN' ? (s.borrador?.[id] ?? null) : null), resultado: (s.estado === 'FINALIZADA' || s.modo_correccion === 'GUIADO') ? (it?.resultado || null) : null, marcada: false };
  }).filter(Boolean);
  return {
    id: s.id, estado: s.estado, version:s.version, modo: s.modo_correccion,
    cantidad: uids.length, totalRespondidas: preguntas.filter(q => q.opcion != null).length,
    creadaEn: s.creada_en, temas: s.temas || [], procedencia: s.procedencia,
    preguntas
  };
}

async function recuperarF1(ctx, s, intentos) {
  const sesion = sesionF1(s, intentos);
  if (s.modo_correccion !== 'GUIADO' && s.estado !== 'FINALIZADA') return sesion;
  const respondidas = sesion.preguntas.filter(q => q.resultado).map(q => q.idPregunta);
  const explicaciones = snapshotExp(s,respondidas);
  for (const q of sesion.preguntas) {
    if (!q.resultado) continue;
    const exp = explicaciones.get(q.idPregunta);
    q.feedback = { resultado: q.resultado, respuestaCorrecta: q.letraCorrecta, explicacion: exp?.explicacion || '', referenciaNormativa: exp?.referencia_normativa || '' };
  }
  return sesion;
}

async function crearSesion(ctx, u, body) {
  const requestId=String(body.requestId||'');
  if(!UUID.test(requestId))throw err(400,'SOLICITUD_NO_VALIDA','No se pudo identificar la creación de sesión. Recarga.');
  const existing=await sb(ctx,'GET','aula3_test_sesion',{query:`?select=*&user_id=eq.${safeUser(u)}&request_id=eq.${encodeURIComponent(requestId)}&limit=1`});
  if(existing?.[0])return existing[0];
  const modoRaw = String(body.modo || 'test_tema');
  const modo = ({ test: 'test_aleatorio', test_tema: 'test_tema', test_aleatorio: 'test_aleatorio', simulacro: 'simulacro', repaso_errores: 'repaso_errores' })[modoRaw] || 'test_tema';
  let temas = Array.isArray(body.temas) ? body.temas.map(Number) : (body.temaId ? [Number(body.temaId)] : []);
  if(temas.some(t=>!Number.isInteger(t)||t<1||t>24)) throw err(400,'TEMA_NO_VALIDO','Tema no válido.');
  let cantidad = Math.max(1, Math.min(60, Number(body.cantidad || 10) | 0));
  if(modo==='simulacro'){if(!['primero','segundo'].includes(body.ejercicio)||![20,40,50].includes(Number(body.cantidad)))throw err(400,'SIMULACRO_INVALIDO','Selecciona ejercicio y tamaño válidos.'); temas=body.ejercicio==='primero'?Array.from({length:24},(_,i)=>i+1):Array.from({length:14},(_,i)=>i+11);cantidad=Number(body.cantidad)===50?60:Number(body.cantidad);}
  const procedencia=({REALES:'EXAMEN_OFICIAL',PROPIAS:'CREACION_PROPIA',EXAMEN_OFICIAL:'EXAMEN_OFICIAL',CREACION_PROPIA:'CREACION_PROPIA',AMBAS:'AMBAS'})[String(body.procedencia||'AMBAS').toUpperCase()]||'AMBAS';
  const evitar = body.evitarRepetidas !== false;
  const modoCorreccion = modo==='simulacro'?'EXAMEN':body.modoCorreccion === 'GUIADO' ? 'GUIADO' : (modo === 'simulacro' || body.examen === true || body.modoCorreccion === 'EXAMEN' ? 'EXAMEN' : (['EXAMEN'].includes(String(body.modo || '').toUpperCase()) ? 'EXAMEN' : 'GUIADO'));

  let preguntas;
  if (modo === 'repaso_errores') {
    // Solo errores/blancos registrados de la propia cuenta. Un ID del cliente
    // no autoriza a obtener una pregunta arbitraria del banco.
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))].slice(0,60) : [];
    const errs = await sbAll(ctx,'aula3_progreso_pregunta', `?select=pregunta_uid&user_id=eq.${safeUser(u)}&ultimo_resultado=in.(ERROR,BLANCO)&order=updated_at.desc,pregunta_uid.asc`);
    const propios=new Set((errs||[]).map(r=>r.pregunta_uid));
    const elegidos=ids.length?ids.filter(id=>propios.has(id)):[...propios];
    preguntas=elegidos.map(id=>POR_ID.get(id)).filter(Boolean).slice(0,cantidad);
    if (!preguntas.length) throw err(400, 'SIN_ERRORES', 'No tienes errores pendientes para repasar.');
  } else {
    const vistos = new Set();
    if (evitar) {
      const prev = await sbAll(ctx,'aula3_progreso_pregunta', `?select=pregunta_uid&user_id=eq.${safeUser(u)}&order=pregunta_uid.asc`);
      for (const r of prev || []) vistos.add(r.pregunta_uid);
    }
    preguntas = seleccionar({ temas, cantidad, procedencia, evitar, vistos, equilibrada: body.seleccion !== 'azar', soloABCD: modo==='simulacro' });
  }
  if(modo==='simulacro'&&preguntas.length!==cantidad) throw err(503,'BANCO_INSUFICIENTE','No hay suficientes preguntas válidas.');
  if (!preguntas.length) throw err(400, 'SIN_PREGUNTAS', 'No hay preguntas disponibles con esos filtros.');
  // Cargar el test existente, responder y finalizar no consumen el cupo.
  // El límite se comprueba antes de abandonar cualquier sesión anterior.
  await consumirLimite(ctx,'test_inicio',u.userId);
  await consumirLimite(ctx,'test_preguntas',u.userId,preguntas.length);


  const duracion = modo==='simulacro' ? cantidad : null;
  const created=await rpcAtom(ctx,'crear_sesion_atomica',{
    p_user_id:u.userId,p_request_id:requestId,p_modo:modo,p_modo_correccion:modoCorreccion,
    p_temas:temas,p_procedencia:procedencia,p_preguntas_uid:preguntas.map(q=>q.id),p_duracion_min:duracion
  });
  return created;
}

/* ---- Enrutado ---- */
async function handle(ctx) {
  const req = ctx.request;
  const url = new URL(req.url);
  let p = url.pathname.replace(/^\/aulas\/auxiliar\/api/, '').replace(/\/+$/, '') || '/';
  const method = String(req.method || 'GET').toUpperCase();

  if(method!=='GET'){
    const origin=req.headers.get('Origin');
    if(origin&&origin!==url.origin)throw err(403,'ORIGEN_NO_VALIDO','Origen de solicitud no válido.');
    const max=p==='/aula/solicitud'?4*1024*1024+16384:65536;
    const length=Number(req.headers.get('Content-Length')||0);
    if(length>max)throw err(413,'SOLICITUD_DEMASIADO_GRANDE','La solicitud supera el tamaño permitido.');
  }
  if (method === 'GET' && p === '/health') return ok({ estado: env(ctx,'AULA3_ENABLED')==='1'?'ok':'preparacion', aula:3 });
  if(env(ctx,'AULA3_ENABLED')!=='1') throw err(503,'AULA_EN_PREPARACION','Aula 3 está en preparación. Aún no se admiten solicitudes.');
  if (p === '/aula/ruta-diaria') return rutaDiaria({ctx,req,aula:3,sb,requireActiva,consumirLimite,ok,err});

  if (method === 'GET' && p === '/csrf') return ok({ csrf: 'bearer-' + Date.now().toString(36) });

  function redirectAutorizado(req, body) {
    let destino = String(body.redirect_to || '').trim();
    if (!destino) {
      try { destino = new URL(String(req.headers.get('Referer') || '')).origin + '/aulas/auxiliar/'; } catch (_) {}
    }
    if (!destino) destino = new URL(req.url).origin + '/aulas/auxiliar/';
    try {
      const u = new URL(destino);
      const mismoOrigen=u.origin===new URL(req.url).origin;
      const permitido=u.protocol==='https:' && mismoOrigen && u.pathname==='/aulas/auxiliar/' && !u.search && !u.hash;
      return permitido ? u.toString() : '';
    } catch (_) { return ''; }
  }

  if (method === 'POST' && p === '/auth/otp') {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim();
    if (!email) throw err(400, 'CORREO_REQUERIDO', 'Introduce tu correo electrónico.');
    if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err(400,'EMAIL_NO_VALIDO','Introduce un correo electrónico válido.');
    const redirect_to = redirectAutorizado(req, body);
    if (!redirect_to) throw err(400, 'REDIRECCION_NO_VALIDA', 'No se ha podido preparar el enlace de acceso.');
    const urlBase = env(ctx, 'SUPABASE_URL').replace(/\/+$/, '');
    const key = env(ctx, 'SUPABASE_ANON_KEY') || env(ctx, 'SUPABASE_PUBLISHABLE_KEY') || env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
    if (!urlBase || !key) throw err(503, 'BACKEND_NO_CONFIGURADO', 'El acceso con enlace no está configurado todavía.');
    // Supabase rechaza create_user:false con otp_disabled en este proyecto.
    // Crear el usuario de auth no concede acceso: la autorización ACTIVA se comprueba después por UUID.
    // GoTrue lee redirect_to de la QUERY STRING (no del cuerpo JSON): si va en el body,
    // el correo usa el Site URL del proyecto y el enlace no vuelve al aula.
    const ip=ipCloudflare(req);
    if(ip) await consumirLimite(ctx,'otp_ip',ip);
    await consumirLimite(ctx,'otp_email',email.toLowerCase());
    const payload = { email, create_user: true };
    const endpoint = `${urlBase}/auth/v1/otp?redirect_to=${encodeURIComponent(redirect_to)}`;
    const res = await fetch(endpoint, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw err(400, 'ENLACE_NO_ENVIADO', data.msg || data.message || 'No se ha podido enviar el enlace de acceso.');
    return ok({ enviado: true });
  }

  if (method === 'POST' && p === '/auth/verify-link') {
    const body = await req.json().catch(() => ({}));
    const token_hash = String(body.token_hash || '').trim();
    const token = String(body.token || '').trim();
    const type = String(body.type || 'magiclink').trim();
    if (!token_hash && !token) throw err(400, 'ENLACE_NO_VALIDO', 'El enlace de acceso no es válido.');
    const ip=ipCloudflare(req);
    if(ip) await consumirLimite(ctx,'verify_ip',ip);
    const urlBase = env(ctx, 'SUPABASE_URL').replace(/\/+$/, '');
    const key = env(ctx, 'SUPABASE_ANON_KEY') || env(ctx, 'SUPABASE_PUBLISHABLE_KEY') || env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
    if (!urlBase || !key) throw err(503, 'BACKEND_NO_CONFIGURADO', 'El acceso con enlace no está configurado todavía.');
    if (token_hash) {
      const res = await fetch(`${urlBase}/auth/v1/verify`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ token_hash, type }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.access_token) throw err(400, 'ENLACE_CADUCADO', 'El enlace ha caducado o ya se ha utilizado. Solicita uno nuevo.');
      return ok({ access_token: data.access_token, expires_in: data.expires_in || 3600, usuario: { id: data.user?.id || '', email: data.user?.email || '' } });
    }
    // Plantillas clásicas de Supabase: /auth/v1/verify?token=...&type=magiclink (302 con tokens en el fragmento).
    const destino = redirectAutorizado(req, body) || new URL(req.url).origin + '/aulas/auxiliar/';
    const res = await fetch(`${urlBase}/auth/v1/verify?token=${encodeURIComponent(token)}&type=${encodeURIComponent(type)}&redirect_to=${encodeURIComponent(destino)}`, { redirect: 'manual' });
    const loc = res.headers.get('location') || '';
    let frag = '';
    try { frag = loc.includes('#') ? loc.split('#')[1] : new URL(loc, urlBase).hash.replace(/^#/, ''); } catch (_) {}
    const params = new URLSearchParams(frag);
    const access_token = params.get('access_token') || '';
    if (!access_token) throw err(400, 'ENLACE_CADUCADO', 'El enlace ha caducado o ya se ha utilizado. Solicita uno nuevo.');
    let usuario = { id: '', email: '' };
    try {
      const payload = JSON.parse(atob(access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      usuario = { id: payload.sub || '', email: payload.email || '' };
    } catch (_) {}
    return ok({ access_token, expires_in: Number(params.get('expires_in') || 3600), usuario });
  }

  if (method === 'POST' && p === '/auth/logout') {
    const urlBase = env(ctx, 'SUPABASE_URL').replace(/\/+$/, '');
    const key = env(ctx, 'SUPABASE_ANON_KEY') || env(ctx, 'SUPABASE_PUBLISHABLE_KEY') || env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
    const token = BEARER(req);
    if (urlBase && key && token) {
      try { await fetch(`${urlBase}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${token}` } }); } catch (_) {}
    }
    return ok({ cerrado: true });
  }

  // Solicitud de acceso Aula 3: reservar primero la fila y una ruta única.
  // Nunca se sube un objeto si no existe una fila confirmada que lo referencia.
  if (p === '/aula/solicitud' && method === 'GET') {
    const u = await authUser(ctx, req);
    const rows = await sb(ctx, 'GET', 'aula3_solicitud_acceso', { query: `?select=id,email,pedido_amazon,estado,creado_en,actualizado_en,revisado_en,nota_admin,justificante_nombre,justificante_ruta&user_id=eq.${safeUser(u)}&order=creado_en.desc&limit=1` });
    const solicitud = Array.isArray(rows) && rows[0] ? rows[0] : null;
    if (solicitud?.estado==='PENDIENTE') {
      solicitud.justificante_confirmado = solicitud.justificante_ruta && rutaJustificanteValida(solicitud.justificante_ruta,u.userId)
        ? await justificanteExiste(ctx,solicitud.justificante_ruta).catch(()=>null) : false;
    }
    return ok({ solicitud });
  }
  if (p === '/aula/solicitud' && method === 'POST') {
    const u = await authUser(ctx, req);
    const body = await req.json().catch(() => ({}));
    const email = safeText(u.email, 254).toLowerCase();
    const pedido = safeText(body.pedido_amazon, 40);
    const pedido_normalizado = normalizarPedido(pedido);
    const justificante_nombre = safeText(body.justificante_nombre, 120);
    const justificante_datos = typeof body.justificante_datos === 'string' ? body.justificante_datos : '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err(400, 'EMAIL_NO_VALIDO', 'Introduce un correo electrónico válido.');
    if (body.email && safeText(body.email,254).toLowerCase() !== email) throw err(400,'EMAIL_NO_COINCIDE','Usa el correo con el que has confirmado tu identidad.');
    if (!pedidoValido(pedido)) throw err(400, 'PEDIDO_NO_VALIDO', 'Introduce un número de pedido de Amazon válido (ejemplo: 123-1234567-1234567).');
    let bin = null, mime = null;
    if (justificante_nombre || justificante_datos) {
      if (!justificante_nombre || !justificante_datos) throw err(400, 'JUSTIFICANTE_NO_VALIDO', 'Adjunta de nuevo el justificante.');
      const m = justificante_datos.match(/^data:([\w.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!m) throw err(400, 'JUSTIFICANTE_NO_VALIDO', 'El justificante no tiene un formato válido.');
      const b64 = m[2].replace(/\s+/g, '');
      // Limit before decoding as well as after decoding.
      if (b64.length > 4 * Math.ceil(3 * 1024 * 1024 / 3)) throw err(400, 'JUSTIFICANTE_DEMASIADO_GRANDE', 'El justificante supera el tamaño máximo permitido (3 MB).');
      try { bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); }
      catch (_) { throw err(400, 'JUSTIFICANTE_NO_VALIDO', 'El justificante no tiene un formato válido.'); }
      if (bin.length > 3 * 1024 * 1024) throw err(400, 'JUSTIFICANTE_DEMASIADO_GRANDE', 'El justificante supera el tamaño máximo permitido (3 MB).');
      mime = detectarMimeJustificante(bin);
      if (!mime || mime !== m[1].toLowerCase()) throw err(400, 'JUSTIFICANTE_NO_VALIDO', 'El archivo no coincide con el tipo permitido.');
    }

    async function leerPropia() {
      const rows = await sb(ctx, 'GET', 'aula3_solicitud_acceso', { query: `?select=id,user_id,estado,pedido_normalizado,justificante_nombre,justificante_ruta,justificante_tipo&user_id=eq.${safeUser(u)}&order=creado_en.desc&limit=1` });
      if (!Array.isArray(rows)) throw err(502, 'BACKEND_NO_DISPONIBLE', 'No se pudo verificar la solicitud.');
      return rows[0] || null;
    }
    async function completar(sol, yaExistia) {
      if (!sol || sol.user_id !== u.userId) throw err(502, 'SOLICITUD_NO_CONFIRMADA', 'No se ha podido confirmar la solicitud. Inténtalo de nuevo.');
      let ruta = sol.justificante_ruta;
      // Una solicitud ya revisada no se modifica ni se reabre.
      if (sol.estado !== 'PENDIENTE') return ok({ solicitud: sol, yaExistia:true });
      // A pending legacy request without proof can be completed only by its
      // owner, with the original order, and with an atomic conditional PATCH.
      if (yaExistia && !ruta && sol.pedido_normalizado === pedido_normalizado) {
        if (!bin) throw err(400,'JUSTIFICANTE_OBLIGATORIO','Adjunta el justificante para completar tu solicitud.');
        const nuevaRuta=`${u.userId}/${crypto.randomUUID()}.${extensionJustificante(mime)}`;
        const updated=await sb(ctx,'PATCH','aula3_solicitud_acceso',{
          query:`?id=eq.${encodeURIComponent(sol.id)}&user_id=eq.${safeUser(u)}&estado=eq.PENDIENTE&pedido_normalizado=eq.${encodeURIComponent(pedido_normalizado)}&justificante_ruta=is.null`,
          body:{justificante_nombre,justificante_ruta:nuevaRuta,justificante_tipo:mime,actualizado_en:new Date().toISOString()},prefer:'return=representation'
        }).catch(()=>null);
        const confirmada=Array.isArray(updated)&&updated.length===1 ? updated[0] : await leerPropia().catch(()=>null);
        if (!confirmada || confirmada.user_id!==u.userId || confirmada.id!==sol.id || confirmada.pedido_normalizado!==pedido_normalizado)
          throw err(503,'SOLICITUD_NO_CONFIRMADA','No se ha podido confirmar la solicitud. Inténtalo de nuevo.');
        if (confirmada.estado!=='PENDIENTE') return ok({solicitud:confirmada,yaExistia:true});
        sol=confirmada; ruta=sol.justificante_ruta;
        if(!ruta) throw err(503,'JUSTIFICANTE_PENDIENTE','No se pudo reservar el justificante. Inténtalo de nuevo.');
      }
      if (ruta && (sol.pedido_normalizado === pedido_normalizado)) {
        if (!rutaJustificanteValida(ruta, u.userId)) throw err(502, 'JUSTIFICANTE_NO_VALIDO', 'No se pudo verificar el justificante reservado.');
        let exists = await justificanteExiste(ctx, ruta);
        if (!exists) {
          if (!bin || mime !== sol.justificante_tipo || extensionJustificante(mime) !== ruta.split('.').pop())
            throw err(409, 'JUSTIFICANTE_PENDIENTE', 'La solicitud se ha reservado. Adjunta de nuevo el mismo tipo de justificante y reintenta.');
          let up;
          try {
            const urlBase = env(ctx, 'SUPABASE_URL').replace(/\/+$/, '');
            const key = env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
            up = await fetch(`${urlBase}/storage/v1/object/aula3-justificantes/${ruta}`, {
              method: 'POST', headers: { apikey:key, Authorization:`Bearer ${key}`, 'Content-Type':mime, 'x-upsert':'false' }, body:bin
            });
          } catch (_) { /* Respuesta incierta: comprobar, nunca borrar un objeto enlazado. */ }
          if (!up?.ok) {
            exists = await justificanteExiste(ctx, ruta);
            if (!exists) throw err(503,'JUSTIFICANTE_NO_GUARDADO','La solicitud está reservada. Adjunta de nuevo el justificante para completar el envío.');
          }
        }
      } else if (ruta && yaExistia) {
        // No permitir usar una reserva de otro pedido de la misma cuenta.
        return ok({ solicitud: sol, yaExistia:true });
      }
      return ok(yaExistia ? { solicitud:sol, yaExistia:true } : { solicitud:sol, creada:true });
    }

    const propia = await leerPropia();
    if (propia && ['PENDIENTE','AUTORIZADA'].includes(String(propia.estado))) return completar(propia, true);
    const pedidoExistente = await sb(ctx, 'GET', 'aula3_solicitud_acceso', { query: `?select=id,user_id,estado&pedido_normalizado=eq.${encodeURIComponent(pedido_normalizado)}&limit=1` });
    if (Array.isArray(pedidoExistente) && pedidoExistente[0] && pedidoExistente[0].user_id !== u.userId) {
      throw err(409, 'PEDIDO_YA_REGISTRADO', 'Este número de pedido ya tiene una solicitud registrada. Si crees que es un error, contacta con OpoRadarCádiz.');
    }
    if (!bin) throw err(400, 'JUSTIFICANTE_OBLIGATORIO', 'Adjunta una captura o un PDF del pedido de Amazon (máximo 3 MB).');
    const ruta = `${u.userId}/${crypto.randomUUID()}.${extensionJustificante(mime)}`;
    const payload = { user_id:u.userId, email, pedido_amazon:pedido, pedido_normalizado, estado:'PENDIENTE',
      actualizado_en:new Date().toISOString(), justificante_nombre:bin ? justificante_nombre : null,
      justificante_ruta:ruta, justificante_tipo:mime };
    let sol;
    try {
      const rows = await sb(ctx,'POST','aula3_solicitud_acceso',{body:payload,prefer:'return=representation'});
      sol = Array.isArray(rows) ? rows[0] : rows;
      if (!sol || sol.user_id !== u.userId || sol.pedido_normalizado !== pedido_normalizado || sol.justificante_ruta !== ruta)
        throw err(502,'SOLICITUD_NO_CONFIRMADA','No se ha podido confirmar la solicitud. Inténtalo de nuevo.');
    } catch (e) {
      // Recuperar respuesta perdida o ganador concurrente de UNIQUE. Nunca subir
      // usando la ruta inventada por un INSERT rechazado o aún no confirmado.
      const winner = await leerPropia().catch(()=>null);
      if (winner && winner.pedido_normalizado === pedido_normalizado && ['PENDIENTE','AUTORIZADA'].includes(winner.estado)) return completar(winner, true);
      const other = await sb(ctx,'GET','aula3_solicitud_acceso',{query:`?select=user_id&pedido_normalizado=eq.${encodeURIComponent(pedido_normalizado)}&limit=1`}).catch(()=>null);
      if (Array.isArray(other) && other[0] && other[0].user_id !== u.userId) throw err(409,'PEDIDO_YA_REGISTRADO','Este número de pedido ya tiene una solicitud registrada.');
      throw e;
    }
    return completar(sol, false);
  }

  // Panel de administración (solo administradoras registradas).
  // Métricas agregadas y de solo lectura; el acceso requiere la misma guarda del panel.
  if (p === '/admin/resumen' && method === 'GET') {
    const admin = await requireAdmin(ctx, req);
    const rows = await sbAll(ctx,'aula3_solicitud_acceso','?select=id,estado&order=id.asc');
    const pendientes = (rows || []).filter(r => String(r.estado) === 'PENDIENTE').length;
    let altas=null;
    try{altas=await adminResumenAltas(ctx)}catch(_){}
    return ok({ admin: { id: admin.userId }, pendientes, total: (rows || []).length, altas });
  }
  if (p === '/admin/solicitudes' && method === 'GET') {
    await requireAdmin(ctx, req);
    const estado = safeText(url.searchParams.get('estado') || '', 20).toUpperCase();
    const q = safeText(url.searchParams.get('q') || '', 120).toLowerCase();
    const rows = await sb(ctx, 'GET', 'aula3_solicitud_acceso', { query: '?select=id,user_id,email,pedido_amazon,pedido_normalizado,estado,creado_en,actualizado_en,revisado_en,revisado_por,nota_admin,justificante_nombre,justificante_ruta&order=creado_en.desc&limit=500' });
    let list = Array.isArray(rows) ? rows : [];
    if (estado) list = list.filter(r => String(r.estado).toUpperCase() === estado);
    if (q) list = list.filter(r => [r.email,r.pedido_amazon,r.pedido_normalizado,r.estado].some(v => String(v||'').toLowerCase().includes(q)));
    try{list=await adminAnotarPeriodos(ctx,list)}catch(_){}
    return ok({ solicitudes: list });
  }
  if (method === 'GET' && p.startsWith('/admin/justificante/')) {
    await requireAdmin(ctx, req);
    const id = decodeURIComponent(p.split('/').pop() || '');
    const rows = await sb(ctx, 'GET', 'aula3_solicitud_acceso', { query: `?select=id,user_id,justificante_ruta,justificante_nombre,justificante_tipo&id=eq.${encodeURIComponent(id)}&limit=1` });
    const sol = Array.isArray(rows) ? rows[0] : null;
    const ruta = String(sol?.justificante_ruta || '');
    if (!sol?.user_id || !rutaJustificanteValida(ruta,sol.user_id)) throw err(404, 'JUSTIFICANTE_NO_ENCONTRADO', 'No hay justificante para esta solicitud.');
    const archivo=await recuperarJustificante(ctx,ruta);
    if(!archivo) throw err(404,'JUSTIFICANTE_NO_ENCONTRADO','No se ha podido recuperar el justificante.');
    const {bytes,mime}=archivo;
    const headers = new Headers();
    headers.set('Content-Type', mime);
    headers.set('Cache-Control', 'no-store');
    headers.set('X-Content-Type-Options','nosniff');
    const nombre=(sol.justificante_nombre||'justificante').replace(/[^a-zA-Z0-9._-]/g,'_').replace(/\.[^.]*$/,'');
    headers.set('Content-Disposition', `attachment; filename="${nombre}.${extensionJustificante(mime)}"`);
    return new Response(bytes, { status: 200, headers });
  }
  {
    const mAdmin = p.match(/^\/admin\/solicitudes\/([^/]+)\/(autorizar|rechazar)$/);
    if (mAdmin && method === 'POST') {
      const admin = await requireAdmin(ctx, req);
      const id = decodeURIComponent(mAdmin[1]);
      const accion = mAdmin[2];
      const body = await req.json().catch(() => ({}));
      const nota = safeText(body.nota, 500) || null;
      const nuevoEstado = accion === 'autorizar' ? 'AUTORIZADA' : 'RECHAZADA';
      const rows = await sb(ctx, 'GET', 'aula3_solicitud_acceso', { query: `?select=id,user_id,email,estado,pedido_normalizado,justificante_ruta&id=eq.${encodeURIComponent(id)}&limit=1` });
      const sol = Array.isArray(rows) ? rows[0] : null;
      if (!sol) throw err(404, 'SOLICITUD_NO_ENCONTRADA', 'La solicitud no existe.');
      if (nuevoEstado === 'RECHAZADA') await protegerAdministrador(ctx,sol.user_id);
      if (nuevoEstado === 'AUTORIZADA' && sol.estado !== 'AUTORIZADA') {
        if (!sol.justificante_ruta || !rutaJustificanteValida(sol.justificante_ruta,sol.user_id) || !await recuperarJustificante(ctx,sol.justificante_ruta))
          throw err(409,'JUSTIFICANTE_PENDIENTE','El justificante aún no está cargado. No se puede aprobar la solicitud.');
      }
      await sbRpc(ctx,'aula3_admin_resolver_solicitud',{p_solicitud_id:id,p_admin_id:admin.userId,p_estado:nuevoEstado,p_nota:nota});
      return ok({ solicitud: { ...sol, estado: nuevoEstado }, accion: nuevoEstado });
    }
  }
  {
    const mRev = p.match(/^\/admin\/autorizaciones\/([^/]+)\/revocar$/);
    if (mRev && method === 'POST') {
      const admin = await requireAdmin(ctx, req);
      const userId = decodeURIComponent(mRev[1]);
      await protegerAdministrador(ctx,userId);
      await sbRpc(ctx,'aula3_admin_revocar_acceso',{p_user_id:userId,p_admin_id:admin.userId});
      return ok({ revocado: true, user_id: userId });
    }
  }
  if (p === '/admin/autorizaciones' && method === 'GET') {
    await requireAdmin(ctx, req);
    const rows = await sb(ctx, 'GET', 'aula3_autorizacion', { query: '?select=user_id,estado,origen,created_at,updated_at&order=updated_at.desc&limit=500' });
    return ok({ autorizaciones: Array.isArray(rows) ? rows : [] });
  }

  // Ficha 7 aislada del banco F1/F2/F3 y de las fichas editoriales.
  if(p.startsWith('/aula/practicos/')){
    const u=await requireActiva(ctx,req);
    if(env(ctx,'AULA3_PRACTICOS_ENABLED')==='0') throw err(404,'NO_ENCONTRADO','Modalidad no disponible.');
    await consumirLimite(ctx,'catalogo',u.userId);
    let rows;
    try{rows=await sb(ctx,'GET','aula3_practicos_catalogo',{query:'?select=contenido&slug=eq.ficha7-v1&limit=1'});}catch{throw err(503,'PRACTICOS_NO_DISPONIBLES','Los supuestos prácticos no están disponibles todavía.');}
    const bank=Array.isArray(rows)&&rows.length===1?rows[0].contenido:null;
    return practicaAuxRoute({req,p,u,secret:env(ctx,'AULA3_RATE_LIMIT_KEY')||env(ctx,'SUPABASE_SERVICE_ROLE_KEY'),bank,ok,err});
  }

  // Catálogos conceptuales C2 separados del banco de preguntas.
  if (method === 'GET' && ['/aula/temario-visual','/aula/biblioteca-normativa'].includes(p)) {
    const u = await requireActiva(ctx, req);
    await consumirLimite(ctx,'catalogo',u.userId);
    const slug = p === '/aula/temario-visual' ? 'temario-visual' : 'biblioteca-normativa';
    const rows = await sb(ctx,'GET','aula3_catalogo_estudio',{query:'?select=contenido&slug=eq.'+slug+'&limit=1'});
    const c=Array.isArray(rows)&&rows.length===1?rows[0].contenido:null;
    const arr=slug==='temario-visual'?c?.explicaciones:c?.normas;
    if (!c || c.version!==1 || c.aula!==3 || c.nivel!=='C2' || !Array.isArray(arr) || arr.length<1 || !Array.isArray(c.temas) || c.temas.length!==24 || c.temas.some((t,i)=>t.id!==i+1)) throw err(503,'CATALOGO_NO_DISPONIBLE','El catálogo no está disponible todavía.');
    if(slug==='temario-visual'&&(arr.length<24||arr.length>350||new Set(arr.map(x=>x?.id)).size!==arr.length||arr.some(x=>typeof x?.id!=='string'||!x.id.startsWith('aux-c2-')||!Number.isInteger(x.tema)||x.tema<1||x.tema>24)||c.temas.some(t=>!t.numExplicaciones||t.numExplicaciones!==arr.filter(x=>x.tema===t.id).length))) throw err(503,'CATALOGO_NO_DISPONIBLE','El catálogo no está disponible todavía.');
    return ok({contenido:c,...(slug==='temario-visual'?{usuarioId:u.userId}:{})});
  }


  // Fichas editoriales separadas, privadas: nunca se sirven desde archivos estáticos.
  // El catálogo no depende del banco de tests y exige autorización ACTIVA en cada lectura.
  if (method === 'GET' && ['/aula/te-explicamos','/aula/normativa'].includes(p)) {
    const u = await requireActiva(ctx, req);
    const tema=Number(url.searchParams.get('tema'));
    if(!Number.isInteger(tema)||tema<1||tema>24) throw err(400,'TEMA_NO_VALIDO','Selecciona un tema.');
    await consumirLimite(ctx,'catalogo',u.userId);
    await cargarBanco(ctx);
    const preguntas=CATALOGO.filter(q=>q.tema_id===tema);
    const explicaciones=await explicacionesPorUid(ctx,preguntas.map(q=>q.id));
    const items=preguntas.map(q=>{
      const e=explicaciones.get(q.id);
      if(!e)return null;
      return {id:q.id,tema:tema,numero:q.ref,referencia:e.referencia_normativa||'',explicacion:e.explicacion||'',urlOficial:enlacePublico(e.url_oficial,true)};
    }).filter(Boolean);
    if(p==='/aula/normativa'){
      const refs=[...new Set(items.map(x=>x.referencia).filter(Boolean))].sort();
      return ok({tema, referencias:refs, normas:refs.map(referencia=>({referencia,urlOficial:items.find(x=>x.referencia===referencia&&x.urlOficial)?.urlOficial||''}))});
    }
    return ok({tema,items});
  }

  // La solicitud y estado de acceso deben funcionar aunque falle el banco.
  if (p === '/sesion' && method === 'GET') {
    let u;
    try { u=await authUser(ctx,req); }
    catch(e){ if(e.status===401)return ok({autenticado:false,autorizado:false}); throw e; }
    const rows=await sb(ctx,'GET','aula3_autorizacion',{query:`?select=user_id,estado&user_id=eq.${safeUser(u)}&limit=1`});
    if(!Array.isArray(rows)) throw err(503,'ACCESO_NO_VERIFICADO','No se pudo verificar el acceso.');
    const autorizado=rows.length===1 && rows[0].estado==='ACTIVA';
    const trial = autorizado && env(ctx,'AULA3_TRIAL_INFO')==='1'
      ? await leerTrialInformativo(ctx,u) : null;
    return ok({autenticado:true,autorizado,usuario:{id:u.userId,email:u.email},...(trial?{trial}:{}),...(autorizado?{}:{error:{code:'NO_AUTORIZADO',message:'Tu cuenta no tiene acceso activo a Aula 3.'}})});
  }

  // Todas las rutas de contenido necesitan el banco definitivo, siempre en servidor.
  // Verificar la identidad y el permiso antes de consultar el banco.
  // Las rutas desconocidas no cargan las preguntas aprobadas.
  const esRutaBanco=['/aula','/catalogo','/aula/progreso','/aula/errores','/aula/test','/sesion','/sesion/activa'].includes(p)
    || /^\/aula\/errores\/[^/]+$/.test(p)
    || /^\/aula\/test\/[^/]+(?:\/(responder|guardar|finalizar|abandonar))?$/.test(p)
    || /^\/sesion\/[^/]+\/(responder|finalizar|abandonar)$/.test(p);
  if(!esRutaBanco) throw err(404,'NO_ENCONTRADO','Ruta no encontrada.');
  const u=await requireActiva(ctx,req);
  if(p==='/aula/progreso'&&method==='POST') return ok({sincronizado:true});
  if(!(/^\/aula\/test\/[^/]+(?:\/(responder|guardar|finalizar|abandonar))?$/.test(p)||/^\/sesion\/[^/]+\/(responder|finalizar|abandonar)$/.test(p)||p==='/sesion/activa')) await cargarBanco(ctx);

  if (p === '/aula' && method === 'GET') {
    return ok({ banco: { total: CATALOGO.length, totalComercial: CATALOGO.length, checksum: 'aprobado-auxiliar', privado: true } });
  }

  if (p === '/catalogo' && method === 'GET') {
    const temas = [...new Set(CATALOGO.map((q) => q.tema_id))].sort((a, b) => a - b).map((n) => {
      const qs = CATALOGO.filter((q) => q.tema_id === n);
      return { id: n, tema_id: n, nombre: qs[0].tema, tema: qs[0].tema, total: qs.length, oficiales: qs.filter((q) => q.origen_norm === 'EXAMEN_OFICIAL').length, propias: qs.filter((q) => q.origen_norm !== 'EXAMEN_OFICIAL').length };
    });
    return ok({ total: CATALOGO.length, temas, catalogo: { totalPreguntas: CATALOGO.length, temas: temas.map(t => ({ ...t, porProcedencia: { EXAMEN_OFICIAL: t.oficiales, CREACION_PROPIA: t.propias } })), cantidades: [10, 20, 30, 40, 50, 60], esMuestraLocal: false } });
  }

  if (p === '/aula/progreso' && method === 'GET') {
    const filas = await sbAll(ctx,'aula3_progreso_pregunta', `?select=pregunta_uid,ultimo_resultado,aciertos_seguidos,updated_at&user_id=eq.${safeUser(u)}&order=updated_at.desc,pregunta_uid.asc`);
    const sesiones = await sb(ctx, 'GET', 'aula3_test_sesion', { query: `?select=id,modo,modo_correccion,estado,temas,cantidad_solicitada,creada_en,finalizada_en,resumen&user_id=eq.${safeUser(u)}&order=creada_en.desc&limit=200` });
    const historial = (sesiones || []).filter((s) => s.estado === 'FINALIZADA').map((s) => ({
      id: s.id, modo: s.modo === 'test_aleatorio' ? 'test' : s.modo,
      cantidad: s.cantidad_solicitada, finalizadoAt: s.finalizada_en,
      aciertos: s.resumen?.aciertos || 0, fallos: s.resumen?.fallos || 0, errores: s.resumen?.errores || 0,
      blancos: s.resumen?.blancos || 0, puntuacion: s.resumen?.puntuacion || 0
    }));
    const historialReal=await rpcAtom(ctx,'resumen_historial',{p_user_id:u.userId});
    if(!Array.isArray(historialReal))throw err(503,'PROGRESO_NO_VERIFICADO','No se han podido verificar los datos de aprendizaje.');
    const histPorUid=new Map(historialReal.map(h=>[h.pregunta_uid,h]));
    const porPregunta = {};
    const pendientes = [];
    for (const f of filas || []) {
      const q=POR_ID.get(f.pregunta_uid), h=histPorUid.get(f.pregunta_uid) || {};
      porPregunta[f.pregunta_uid] = {...f,...h,temaId:q?.tema_id||null,temaNombre:q?.tema||'',enunciado:q?.pregunta||''};
      if (f.ultimo_resultado === 'ERROR' || f.ultimo_resultado === 'BLANCO') {
        const q = POR_ID.get(f.pregunta_uid);
        pendientes.push({ id: f.pregunta_uid, idPregunta: f.pregunta_uid, pregunta_uid: f.pregunta_uid, enunciado: q?.pregunta || '', tema_id: q?.tema_id || null, ultimo_resultado: f.ultimo_resultado, updated_at: f.updated_at,ultimoModo:h.ultimoModo||'',fallos:h.errores||0 });
      }
    }
    const resumen = resumenDe((filas || []).map(x=>({resultado:x.ultimo_resultado})));
    const marks=await sbAll(ctx,'aula3_marcada',`?select=pregunta_uid,marcada,updated_at&user_id=eq.${safeUser(u)}&marcada=eq.true&order=pregunta_uid.asc`);
    const marcadas=marks.map(m=>{const q=POR_ID.get(m.pregunta_uid);return {idPregunta:m.pregunta_uid,temaNombre:q?.tema||'',enunciado:q?.pregunta||'',marcadaAt:m.updated_at};});
    const porTema=Object.values((filas||[]).reduce((a,r)=>{const q=POR_ID.get(r.pregunta_uid);if(!q)return a;const t=a[q.tema_id] ||= {temaId:q.tema_id,nombre:q.tema,total:0,aciertos:0,errores:0,blancos:0};t.total++;t[r.ultimo_resultado==='ACIERTO'?'aciertos':r.ultimo_resultado==='ERROR'?'errores':'blancos']++;return a;},{}));
    for(const t of porTema){const qs=Object.values(porPregunta).filter(q=>q.temaId===t.temaId);t.intentos=qs.reduce((n,q)=>n+Number(q.intentos||0),0);t.aciertos=qs.reduce((n,q)=>n+Number(q.aciertos||0),0);t.errores=qs.reduce((n,q)=>n+Number(q.errores||0),0);t.pendientesRepaso=qs.filter(q=>['ERROR','BLANCO'].includes(q.ultimo_resultado)).length;}
    const porModalidad = {};
    for (const h of historial) { const k = h.modo; if (!porModalidad[k]) porModalidad[k] = { sesiones: 0 }; porModalidad[k].sesiones++; }
    return ok({ progreso: {
      por_pregunta: porPregunta, porPregunta, por_modalidad: porModalidad, sesiones: historial,
      pendientesRepaso: pendientes, errores_pendientes: pendientes, marcadas,porTema,por_tema:porTema,intentos:historialReal.reduce((n,q)=>n+q.intentos,0),aciertos:historialReal.reduce((n,q)=>n+q.aciertos,0),errores:historialReal.reduce((n,q)=>n+q.errores,0),blancos:historialReal.reduce((n,q)=>n+q.blancos,0),
      totales: { preguntas_distintas: (filas || []).length, aciertos: resumen.aciertos, errores: resumen.errores, blancos: resumen.blancos },
      resumen
    }, sincronizado: true });
  }

  if (p === '/aula/errores' && method === 'GET') {
    const filas = await sbAll(ctx,'aula3_progreso_pregunta', `?select=pregunta_uid,ultimo_resultado,aciertos_seguidos,updated_at&user_id=eq.${safeUser(u)}&ultimo_resultado=in.(ERROR,BLANCO)&order=updated_at.desc,pregunta_uid.asc`);
    const historico=await rpcAtom(ctx,'resumen_historial',{p_user_id:u.userId});
    const hMap=new Map((historico||[]).map(h=>[h.pregunta_uid,h]));
    const errores = (filas || []).map((f) => {
      const q = POR_ID.get(f.pregunta_uid);
      return { id: f.pregunta_uid, idPregunta: f.pregunta_uid, pregunta_uid: f.pregunta_uid, tema_id: q?.tema_id || null, tema: q?.tema || '', enunciado: q?.pregunta || '', opciones: q ? opcionesDe(q) : [], ultimo_resultado: f.ultimo_resultado, estado: 'pendiente', updated_at: f.updated_at,ultimoModo:hMap.get(f.pregunta_uid)?.ultimoModo||'',fallos:hMap.get(f.pregunta_uid)?.errores||0 };
    });
    return ok({ errores, total: errores.length });
  }

  // Ficha 4: corrección pedagógica bajo demanda de un error REAL de la cuenta.
  // El vínculo compuesto verifica propietario y sesión; nunca entrega una clave
  // por un mero identificador del banco ni a partir de un intento en curso.
  const correccionError = p.match(/^\/aula\/errores\/([^/]+)$/);
  if (correccionError && method === 'GET') {
    let uid;
    try { uid = decodeURIComponent(correccionError[1]); }
    catch { throw err(400, 'PREGUNTA_NO_VALIDA', 'Referencia de pregunta no válida.'); }
    if (!/^[A-Za-z0-9._-]{1,160}$/.test(uid))
      throw err(400, 'PREGUNTA_NO_VALIDA', 'Referencia de pregunta no válida.');
    const filas = await sb(ctx, 'GET', 'aula3_test_intento', {
      query: `?select=respuesta,resultado,respondida_en,modo,sesion:aula3_test_sesion!aula3_intento_owner_fk!inner(estado,snapshot)&user_id=eq.${safeUser(u)}&pregunta_uid=eq.${encodeURIComponent(uid)}&resultado=in.(ERROR,BLANCO)&sesion.estado=eq.FINALIZADA&order=respondida_en.desc&limit=1`
    });
    const it = filas?.[0];
    const q=it?.sesion?.snapshot?.[uid];
    if (!it || it.sesion?.estado !== 'FINALIZADA' || !q)
      throw err(404, 'ERROR_NO_ENCONTRADO', 'La corrección estará disponible al finalizar el test en el que fallaste esta pregunta.');
    const exp=q.explicacion_obj;
    const textoRespuesta = letra => ({A:q.a,B:q.b,C:q.c,D:q.d})[letra] || '';
    return ok({ detalle: {
      preguntaId: uid,
      resultado: it.resultado,
      respuestaAnterior: it.respuesta ? { letra:it.respuesta, texto:textoRespuesta(it.respuesta) } : null,
      respuestaCorrecta: { letra:q.correcta, texto:textoRespuesta(q.correcta) },
      explicacion: exp?.explicacion || '',
      explicacionEstado: exp?.estado || 'PENDIENTE',
      referenciaNormativa: exp?.referencia_normativa || '',
      urlOficial: enlacePublico(exp?.url_oficial,true),
      fechaIntento: it.respondida_en
    }});
  }

  if (p === '/aula/test' && method === 'POST') {
    const s = await crearSesion(ctx, u, await req.json().catch(() => ({})));
    return ok({ sesion: sesionAula(s), servidorAt: new Date().toISOString() });
  }

  if (p === '/sesion' && method === 'POST') {
    const b=await req.json().catch(()=>({}));
    const s = await crearSesion(ctx,u,{...b,modoCorreccion:b.modo==='EXAMEN'?'EXAMEN':'GUIADO',modo:'test_tema'});
    const intentos = await getIntentos(ctx,u,s.id);
    return ok({ sesion: sesionF1(s, intentos), abandonadas: [], aviso: '' });
  }
  if (p === '/sesion/activa' && method === 'GET') {
    const filas = await sb(ctx, 'GET', 'aula3_test_sesion', { query: `?select=*&user_id=eq.${safeUser(u)}&modo=eq.test_tema&estado=eq.EN_CURSO&order=creada_en.desc&limit=1` });
    if (!filas?.[0]) return ok({ sesion: null });
    return ok({ sesion: await recuperarF1(ctx, filas[0], await getIntentos(ctx, u, filas[0].id)) });
  }

  if(p==='/aula/test/activa'&&method==='GET'){
    const modo=String(url.searchParams.get('modo')||'');
    if(!['test_aleatorio','simulacro','repaso_errores'].includes(modo))throw err(400,'OPERACION_NO_VALIDA','Modalidad no válida.');
    const rows=await sb(ctx,'GET','aula3_test_sesion',{query:`?select=*&user_id=eq.${safeUser(u)}&estado=eq.EN_CURSO&modo=eq.${modo}&order=creada_en.desc&limit=1`});
    return ok({sesion:rows?.[0]?sesionAula(rows[0]):null,servidorAt:new Date().toISOString()});
  }
  let m = p.match(/^\/aula\/test\/([^/]+)(?:\/(responder|guardar|finalizar|abandonar))?$/);
  if (m) {
    const id=decodeURIComponent(m[1]);
    if(!UUID.test(id))throw err(404,'SESION_NO_ENCONTRADA','Sesión no encontrada.');
    const s=await getSesion(ctx,u,id);
    if(!s)throw err(404,'SESION_NO_ENCONTRADA','Sesión no encontrada.');
    const accion=m[2]||'';
    if(!accion&&method==='GET'){
      if(s.estado==='FINALIZADA'){
        const intentos=await getIntentos(ctx,u,s.id), exp=snapshotExp(s,intentos.map(i=>i.pregunta_uid));
        return ok({sesion:{...sesionAula(s,{final:true}),preguntas:detalleSesion(s,intentos,exp)}});
      }
      return ok({sesion:sesionAula(s),servidorAt:new Date().toISOString()});
    }
    if(method!=='POST')throw err(405,'OPERACION_NO_VALIDA','Operación no disponible.');
    const b=await req.json().catch(()=>({}));
    if(accion==='guardar'){
      const uid=String(b.preguntaId||b.idPregunta||b.pregunta_uid||'');
      const a=await guardarAtom(ctx,u,s,b,uid);
      return ok({guardado:true,version:a.session.version,servidorAt:new Date().toISOString()});
    }
    if(accion==='responder'){
      if(s.modo==='simulacro')throw err(405,'RUTA_SIMULACRO','Usa guardar para el simulacro.');
      const uid=String(b.idPregunta||b.pregunta_uid||b.preguntaId||'');
      if(s.modo_correccion==='EXAMEN'){
        const a=await guardarAtom(ctx,u,s,b,uid);
        return ok({registrada:true,version:a.session.version,resultado:{idPregunta:uid,esCorrecta:null,letraCorrecta:null}});
      }
      const a=await guiadoAtom(ctx,u,s,b,uid),q=preguntaSnapshot(a.session,uid),exp=q.explicacion_obj;
      return ok({registrada:true,version:a.session.version,resultado:{idPregunta:uid,resultado:a.intento.resultado,esCorrecta:a.intento.resultado==='ACIERTO',letraCorrecta:q.correcta,correcta:q.correcta,explicacion:exp?.explicacion||'',explicacionEstado:exp?.estado||'PENDIENTE',referenciaNormativa:exp?.referencia_normativa||'',urlOficial:enlacePublico(exp?.url_oficial,true)}});
    }
    if(accion==='abandonar')return abandonarSesion(ctx,u,s,b);
    if(accion==='finalizar'){
      const {session:fin,intentos}=await finalizar(ctx,u,s,b), exp=snapshotExp(fin,intentos.map(i=>i.pregunta_uid)),detalle=detalleSesion(fin,intentos,exp),resumen=fin.resumen;
      return ok({version:fin.version,sesion:sesionAula(fin,{final:true}),resultado:{id:fin.id,estado:'FINALIZADA',modo:fin.modo==='test_aleatorio'?'test':fin.modo,preguntas:detalle,...resumen,reglas:{nota:fin.modo==='simulacro'?`Puntuación auxiliar: ${resumen.puntosAux} de ${resumen.maximoAux}. ${resumen.aptoAux===null?'Práctica parcial.':resumen.aptoAux?'Umbral alcanzado.':'Por debajo de 5 puntos.'}`:`Nota de práctica ${resumen.nota} sobre 10.`}},resumen,sincronizado:true,detalle});
    }
  }
  m=p.match(/^\/sesion\/([^/]+)\/(responder|finalizar|abandonar)$/);
  if(m){
    const id=decodeURIComponent(m[1]);
    if(!UUID.test(id))throw err(404,'SESION_NO_ENCONTRADA','Sesión no encontrada.');
    const s=await getSesion(ctx,u,id);
    if(!s)throw err(404,'SESION_NO_ENCONTRADA','Sesión no encontrada.');
    if(s.modo!=='test_tema')throw err(405,'OPERACION_NO_VALIDA','Usa la ficha correspondiente para reanudar.');
    if(method!=='POST')throw err(405,'OPERACION_NO_VALIDA','Operación no disponible.');
    const b=await req.json().catch(()=>({}));
    if(m[2]==='responder'){
      const uid=String(b.idPregunta||b.pregunta_uid||'');
      if(typeof b.marcada==='boolean'&&b.opcion===undefined){
        const a=await rpcAtom(ctx,'marcar_sesion_atomica',{p_user_id:u.userId,p_sesion_id:s.id,p_pregunta_uid:uid,p_marcada:b.marcada});
        return ok({registrada:true,marcada:a.marcada,});
      }
      if(s.modo_correccion==='EXAMEN'){
        const a=await guardarAtom(ctx,u,s,b,uid);
        return ok({registrada:true,version:a.session.version,resultado:null});
      }
      const a=await guiadoAtom(ctx,u,s,b,uid),q=preguntaSnapshot(a.session,uid),exp=q.explicacion_obj;
      return ok({registrada:true,version:a.session.version,resultado:{resultado:a.intento.resultado,respuestaCorrecta:q.correcta,esCorrecta:a.intento.resultado==='ACIERTO',explicacion:exp?.explicacion||'',referenciaNormativa:exp?.referencia_normativa||'',urlOficial:enlacePublico(exp?.url_oficial,true)}});
    }
    if(m[2]==='abandonar')return abandonarSesion(ctx,u,s,b);
    const {session:fin,intentos}=await finalizar(ctx,u,s,b),sesion=sesionF1(fin,intentos),exp=snapshotExp(fin,intentos.map(i=>i.pregunta_uid));
    const detalle=sesion.preguntas.map(q=>({idPregunta:q.idPregunta,opcion:q.opcion,resultado:q.resultado,respuestaCorrecta:q.letraCorrecta,explicacion:exp.get(q.idPregunta)?.explicacion||'',referenciaNormativa:exp.get(q.idPregunta)?.referencia_normativa||''}));
    return ok({version:fin.version,resumen:{...resumenDe(intentos),detalle},sesion,sincronizado:true});
  }

  throw err(404, 'NO_ENCONTRADO', 'Ruta no encontrada.');
}

// Altas: solo tras requireAdmin; los registros son exclusivamente informativos.
async function adminResumenAltas(ctx) {
  const total={registradas:0,activas:0,prorrogadas:0,proximas7:0,sin_acceso:0,ultimo_alta:null,proximo_vencimiento:null};
  let last=''; const now=Date.now(), next=now+7*86400000;
  for(let page=0;page<100;page++){
    const rows=await sb(ctx,'GET','aula3_trial_access',{query:'?select=user_id,activation_at,trial_end&order=user_id.asc&limit=100'+(last?'&user_id=gt.'+encodeURIComponent(last):'')});
    if(!Array.isArray(rows)||rows.length>100)throw Error('Datos no disponibles');
    if(!rows.length)return total;
    if(rows.some(r=>!r.user_id||!(/^[0-9a-f-]{36}$/i.test(r.user_id))))throw Error('Datos no disponibles');
    const auth=await sb(ctx,'GET','aula3_autorizacion',{query:'?select=user_id,estado&user_id=in.('+rows.map(r=>r.user_id).join(',')+')&limit=100'});
    if(!Array.isArray(auth))throw Error('Datos no disponibles');
    const states=new Map(auth.map(r=>[r.user_id,r.estado]));
    for(const r of rows){
      const a=Date.parse(r.activation_at), b=Date.parse(r.trial_end);
      if(!Number.isFinite(a)||!Number.isFinite(b)||b-a!==1440*3600000||a>now)throw Error('Datos no disponibles');
      total.registradas++;
      if(!total.ultimo_alta||a>Date.parse(total.ultimo_alta))total.ultimo_alta=new Date(a).toISOString();
      if(states.get(r.user_id)!=='ACTIVA'){total.sin_acceso++;continue}
      if(b<=now){total.prorrogadas++;continue}
      total.activas++;
      if(b<=next)total.proximas7++;
      if(!total.proximo_vencimiento||b<Date.parse(total.proximo_vencimiento))total.proximo_vencimiento=new Date(b).toISOString();
    }
    const newest=rows.at(-1).user_id;
    if(newest===last)throw Error('Paginación no disponible');
    last=newest;
    if(rows.length<100)return total;
  }
  // Nunca devolver contadores parciales como si fueran totales.
  throw Error('Contabilidad no disponible');
}
async function adminAnotarPeriodos(ctx,list) {
  const indexed=new Map();
  const ids=list.map(r=>String(r.id||'')).filter(id=>/^[0-9a-f-]{36}$/i.test(id));
  for(let i=0;i<ids.length;i+=50){
    const rows=await sb(ctx,'GET','aula3_trial_access',{query:'?select=solicitud_id,activation_at,trial_end&solicitud_id=in.('+ids.slice(i,i+50).join(',')+')&limit=50'});
    if(!Array.isArray(rows))throw Error('Datos no disponibles');
    for(const r of rows){
      const a=Date.parse(r.activation_at),b=Date.parse(r.trial_end);
      if(Number.isFinite(a)&&Number.isFinite(b)&&b-a===1440*3600000)indexed.set(r.solicitud_id,{activation_at:new Date(a).toISOString(),trial_end:new Date(b).toISOString()});
    }
  }
  return list.map(r=>indexed.has(r.id)?{...r,trial:indexed.get(r.id)}:r);
}

export async function onRequest(context) {
  try {
    return await handle(context);
  } catch (e) {
    if (!e.status) console.error('[aula3] error no controlado', e);
    const response=bad(e.status || 500, e.code || 'ERROR_INTERNO', e.publicMessage || 'No se ha podido completar la operación.');
    if(e.status===429&&e.retryAfter) response.headers.set('Retry-After',String(e.retryAfter));
    return response;
  }
}
