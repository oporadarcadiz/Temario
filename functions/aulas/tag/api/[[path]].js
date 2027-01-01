import { rutaDiaria } from '../../../lib/ruta-diaria.mjs';
/* OpoRadarCádiz · Aula 4 · backend Cloudflare Pages.
   Única fuente de datos: Supabase (auth.users + aula4_*).
   El banco privado NO está en este repositorio público: vive en la tabla
   protegida aula4_banco_preguntas y solo es legible con service_role.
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
    console.error('[aula4] Supabase', method, table, res.status);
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
  const clave = env(ctx, authLimit?'AULA2_RATE_LIMIT_KEY':'AULA4_RATE_LIMIT_KEY') || env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');
  if (!clave) throw err(503,'LIMITE_NO_DISPONIBLE','No se puede comprobar el límite temporal. Inténtalo más tarde.');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',enc.encode(clave),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('oporadarcadiz:'+(authLimit?'aula2':'aula4')+':rate:v1:'+clase+':'+sujeto)));
  const hash = [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
  let result;
  try { result = await sbRpc(ctx,authLimit?'aula2_consumir_limite':'aula4_consumir_limite',{p_clase:clase,p_sujeto:hash,p_coste:coste}); }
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
  const rows = await sb(ctx, 'GET', 'aula4_autorizacion', { query: `?select=user_id,estado&user_id=eq.${encodeURIComponent(user.userId)}&limit=1` });
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].estado !== 'ACTIVA') {
    throw err(403, 'NO_AUTORIZADO', 'Tu cuenta no tiene acceso activo a Aula 4.');
  }
  return user;
}
// Nunca usar datos del comprador para definir fechas o permisos.
async function leerTrialInformativo(ctx,user) {
  try {
    const admins=await sb(ctx,'GET','aula2_administrador',{query:`?select=user_id&user_id=eq.${safeUser(user)}&limit=1`});
    if(!Array.isArray(admins) || admins.length) return null;
    const rows=await sb(ctx,'GET','aula4_trial_access',{query:`?select=activation_at,trial_end&user_id=eq.${safeUser(user)}&limit=1`});
    if(!Array.isArray(rows) || rows.length!==1) return null;
    const start=new Date(rows[0].activation_at), end=new Date(rows[0].trial_end);
    if(!Number.isFinite(start.getTime()) || end.getTime()-start.getTime()!==60*24*60*60*1000) return null;
    return {activation_at:start.toISOString(),trial_end:end.toISOString(),
      estado:Date.now()<end.getTime()?'INCLUIDO':'PRORROGADO',
      renovacion_voluntaria:true, pagos_disponibles:false};
  } catch {
    // Si falta la nueva tabla o hay una incidencia de lectura, conservar acceso
    // ya autorizado por el mecanismo vigente. Sin cambios en identidad o permiso.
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
  const res = await fetch(`${url}/storage/v1/object/aula4-justificantes/${ruta}`, {headers:{apikey:key,Authorization:`Bearer ${key}`}});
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
    const pagina = await sb(ctx, 'GET', 'aula4_banco_preguntas', {
      query: `?select=*&estado=eq.APROBADA&order=id.asc&limit=1000&offset=${offset}`
    });
    if (!Array.isArray(pagina) || pagina.length === 0) break;
    filas.push(...pagina);
    if (pagina.length < 1000) break;
  }
  if (filas.length !== 1305 || new Set(filas.map(q=>q.id)).size!==1305 || filas.some(q=>!/^TAG-[A-Za-z0-9._-]+$/.test(q.id)||!Number.isInteger(q.tema_id)||q.tema_id<1||q.tema_id>35||![q.a,q.b,q.c,q.d].every(v=>typeof v==='string'&&v.trim())||!['A','B','C','D'].includes(q.correcta))) {
    throw err(503, 'BANCO_NO_DISPONIBLE', 'El banco definitivo de 1.305 preguntas no está disponible en el servidor.');
  }
  CATALOGO = filas.map((q) => ({
    ...q,
    tema_id: Number(q.tema_id) || 0,
    correcta: String(q.correcta || '').toUpperCase().trim(),
    origen_norm: String(q.origen)==='OFICIAL_DEFINITIVA' ? 'EXAMEN_OFICIAL' : (/CREACI/i.test(String(q.origen)) ? 'CREACION_PROPIA' : 'ADAPTACION_EDITORIAL')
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
    if (normativa && !['boe.es','www.boe.es','juntadeandalucia.es','www.juntadeandalucia.es','eur-lex.europa.eu','www.bopcadiz.es','bopcadiz.es'].includes(h)) return '';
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
    origen: q.origen_norm
  };
  return conClave ? { ...base, respuesta: indexLetra(q.correcta), letraCorrecta: q.correcta, fuente:enlacePublico(q.fuente), plantilla:enlacePublico(q.plantilla), fuenteUrl:enlacePublico(q.fuente), plantillaUrl:enlacePublico(q.plantilla) } : base;
}
function barajar(a) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }
function esABCDValida(q) {
  const ops = [q.a,q.b,q.c,q.d].map(v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('es'));
  return ops.every(Boolean) && new Set(ops).size===4 && /^[ABCD]$/.test(String(q.correcta??'').trim().toUpperCase());
}
function seleccionar({ temas = [], cantidad = 10, procedencia = 'AMBAS', evitar = false, vistos = new Set(), equilibrada = true, soloABCD = false }) {
  let pool = CATALOGO.slice();
  if(soloABCD) pool=pool.filter(esABCDValida);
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

/* ---- Reservas didácticas TAG ----
   50 ordinarias + 5 reservas de práctica. No son reservas de un examen oficial
   ni se decide una anulación por haber fallado o dejado en blanco la pregunta.
   El plan se fija en el servidor al crear el intento, no se revela hasta el cierre.
   No hay cambios en los identificadores, claves ni en el esquema de datos. */
function planReservasTAG(s) {
  const plan=s.resumen?.reservasTAG;
  if(plan===undefined) return null;
  const uids=s.preguntas_uid||[];
  if(s.modo!=='simulacro'||plan?.version!==1||s.cantidad_solicitada!==50||uids.length!==55||new Set(uids).size!==55||
     !Array.isArray(plan.anuladas)||plan.anuladas.length>5||new Set(plan.anuladas).size!==plan.anuladas.length||
     plan.anuladas.some(n=>!Number.isInteger(n)||n<1||n>50))
    throw err(503,'RESERVAS_NO_VALIDAS','No se ha podido confirmar el plan de reservas del simulacro.');
  const anuladas=plan.anuladas.slice().sort((a,b)=>a-b);
  return {version:1,anuladas,
    sustituciones:anuladas.map((ordinaria,i)=>({ordinaria,reserva:51+i})),
    reservasNoUtilizadas:Array.from({length:5-anuladas.length},(_,i)=>51+anuladas.length+i)};
}
function puntuablesTAG(s) {
  const plan=planReservasTAG(s),uids=s.preguntas_uid||[];
  if(!plan) return uids;
  const anuladas=new Set(plan.anuladas);
  return uids.slice(0,50).filter((_,i)=>!anuladas.has(i+1)).concat(uids.slice(50,50+anuladas.size));
}
function resumenSesionTAG(s,intentos) {
  const base=resumenDe(intentos);
  if(s.modo==='simulacro'){
    base.puntosTAG=Math.max(0,(4*base.aciertos-base.errores)/4);
    base.aptoTAG=base.total===50?base.puntosTAG>=25:null;
  }
  const plan=planReservasTAG(s);
  if(plan) base.reservasTAG=plan;
  return base;
}
// Snapshot privado de las 50 puntuables. Guarda elecciones y resultado
// derivado (acierto/error/blanco), nunca la letra correcta del banco.
// Una sesión ya finalizada solo se puede leer, no reconstruir del borrador.
function snapshotReservasTAG(s) {
  const plan=planReservasTAG(s);
  const items=s.resumen?.intentosTAG;
  const uids=puntuablesTAG(s);
  const valido=plan&&s.estado==='FINALIZADA'&&Array.isArray(items)&&items.length===50&&
    items.every((it,i)=>it&&Object.keys(it).sort().join(',')==='pregunta_uid,respuesta,resultado'&&
      it.pregunta_uid===uids[i]&&(it.respuesta===null?it.resultado==='BLANCO':
      typeof it.respuesta==='string'&&/^[ABCD]$/.test(it.respuesta)&&['ACIERTO','ERROR'].includes(it.resultado)));
  if(!valido) throw err(503,'RESULTADO_NO_VALIDO','No se ha podido confirmar el resultado guardado del simulacro.');
  const calculado=resumenSesionTAG(s,items);
  for(const k of ['total','aciertos','errores','fallos','blancos','puntuacion','nota','notaSobre10','puntosTAG','aptoTAG'])
    if(calculado[k]!==s.resumen[k])throw err(503,'RESULTADO_NO_VALIDO','No se ha podido confirmar el resultado guardado del simulacro.');
  return items;
}
function resumenPublicoTAG(s) {
  if(planReservasTAG(s))return s.estado==='FINALIZADA'?resumenSesionTAG(s,snapshotReservasTAG(s)):{};
  return s.resumen||{};
}
async function intentosSesion(ctx,u,s) {
  return planReservasTAG(s)?(s.estado==='FINALIZADA'?snapshotReservasTAG(s):[]):getIntentos(ctx,u,s.id);
}
function ordenDetalleReservas(s,detalle) {
  if(!planReservasTAG(s)) return detalle;
  if(detalle.length!==50)throw err(503,'RESULTADO_NO_VALIDO','No se han podido recuperar las 50 preguntas puntuables del resultado guardado.');
  const numeracion=new Map(s.preguntas_uid.map((id,i)=>[id,i+1]));
  return detalle.map(q=>{
    const incoherente=q.resultado==='ACIERTO'?q.opcion!==q.respuesta:q.resultado==='ERROR'?q.opcion===q.respuesta:false;
    return {...q,...(incoherente?{respuesta:null,letraCorrecta:null,explicacion:'',explicacionEstado:'PENDIENTE'}:{}),posicionSimulacro:numeracion.get(q.id)};
  }).sort((a,b)=>a.posicionSimulacro-b.posicionSimulacro);
}
/* ---- Sesiones y corrección ---- */
const getSesion = (ctx, u, id) => sb(ctx, 'GET', 'aula4_test_sesion', { query: `?select=*&id=eq.${encodeURIComponent(id)}&user_id=eq.${safeUser(u)}&limit=1` }).then((r) => r?.[0] || null);
const getIntentos = (ctx, u, id) => sb(ctx, 'GET', 'aula4_test_intento', { query: `?select=*&sesion_id=eq.${encodeURIComponent(id)}&user_id=eq.${safeUser(u)}&order=respondida_en.asc` });
const guardarIntento = (ctx, u, s, preguntaUid, letra) => {
  const q = POR_ID.get(preguntaUid);
  if (!q) return null;
  const resultado = !letra ? 'BLANCO' : (letra === q.correcta ? 'ACIERTO' : 'ERROR');
  return sb(ctx, 'POST', 'aula4_test_intento', {
    query: '?on_conflict=sesion_id,pregunta_uid',
    // La BD solo admite EXAMEN_OFICIAL/CREACION_PROPIA; las adaptaciones editoriales se registran como creación propia.
    body: { sesion_id: s.id, user_id: u.userId, pregunta_uid: preguntaUid, tema_id: q.tema_id, procedencia: q.origen_norm === 'EXAMEN_OFICIAL' ? 'EXAMEN_OFICIAL' : 'CREACION_PROPIA', modo: s.modo, respuesta: letra || null, resultado, finalizacion_id: null },
    prefer: 'resolution=ignore-duplicates,return=minimal'
  }).then(() => ({ resultado, correcta: q.correcta }));
};

async function sincronizarProgreso(ctx, u, intentos) {
  for (const it of intentos) {
    const prev = await sb(ctx, 'GET', 'aula4_progreso_pregunta', { query: `?select=aciertos_seguidos&user_id=eq.${safeUser(u)}&pregunta_uid=eq.${encodeURIComponent(it.pregunta_uid)}&limit=1` });
    const seg = it.resultado === 'ACIERTO' ? Number(prev?.[0]?.aciertos_seguidos || 0) + 1 : 0;
    await sb(ctx, 'POST', 'aula4_progreso_pregunta', {
      query: '?on_conflict=user_id,pregunta_uid',
      body: { user_id: u.userId, pregunta_uid: it.pregunta_uid, ultimo_resultado: it.resultado, aciertos_seguidos: seg, proximo_repaso_at: null, updated_at: new Date().toISOString() },
      prefer: 'resolution=merge-duplicates,return=minimal'
    });
  }
}

function resumenDe(intentos) {
  let aciertos = 0, errores = 0, blancos = 0;
  for (const i of intentos) { if (i.resultado === 'ACIERTO') aciertos++; else if (i.resultado === 'ERROR') errores++; else blancos++; }
  const total = intentos.length;
  return { total, aciertos, errores, fallos: errores, blancos, puntuacion: total ? Number((100 * aciertos / total).toFixed(2)) : 0, nota: total ? Number((10 * aciertos / total).toFixed(2)) : 0, notaSobre10: total ? Number((10 * aciertos / total).toFixed(2)) : 0 };
}

async function explicacionesPorUid(ctx, uids) {
  const ids = [...new Set((uids || []).map(String).filter(Boolean))];
  const out = new Map();
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80);
    const inList = '(' + chunk.map((id) => `"${id.replace(/[^A-Za-z0-9._-]/g, '')}"`).join(',') + ')';
    try {
      const filas = await sb(ctx, 'GET', 'aula4_explicaciones_f1', {
        query: `?select=pregunta_uid,explicacion,referencia_normativa,url_oficial,estado&pregunta_uid=in.${encodeURIComponent(inList)}&estado=in.(VALIDADA,APROBADA)`
      });
      for (const f of filas || []) out.set(String(f.pregunta_uid), f);
    } catch (_) { console.error('[aula4] explicaciones no disponibles'); }
  }
  return out;
}

async function abandonarSesion(ctx, u, s) {
  if (s.estado === 'ABANDONADA') return ok({ estado: 'ABANDONADA', abandonada: true });
  if (s.estado !== 'EN_CURSO') throw err(409, 'SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
  const filas = await sb(ctx, 'PATCH', 'aula4_test_sesion', {
    query: `?id=eq.${encodeURIComponent(s.id)}&user_id=eq.${safeUser(u)}&estado=eq.EN_CURSO`,
    body: { estado: 'ABANDONADA', borrador: {} },
    prefer: 'return=representation'
  });
  if (!filas?.length) throw err(409, 'SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
  return ok({ estado: 'ABANDONADA', abandonada: true });
}

// Fichas 2, 3 y 4: agrupar las operaciones REST del cierre dentro del presupuesto de
// subpeticiones de Pages. Mantiene las claves únicas, permisos y formatos existentes.
async function finalizarPorLotes(ctx, u, s, borrador) {
  const puntuables=puntuablesTAG(s);
  const filas = puntuables.flatMap(uid => {
    const q = POR_ID.get(uid);
    if (!q) return [];
    const v = borrador[uid];
    const letra = Number.isInteger(v) ? ['A', 'B', 'C', 'D'][v] : (typeof v === 'string' ? v.toUpperCase() : null);
    const respuesta = ['A','B','C','D'].includes(letra) && opcionesDe(q).length > indexLetra(letra) ? letra : null;
    return [{
      sesion_id: s.id, user_id: u.userId, pregunta_uid: uid, tema_id: q.tema_id,
      procedencia: q.origen_norm === 'EXAMEN_OFICIAL' ? 'EXAMEN_OFICIAL' : 'CREACION_PROPIA',
      modo: s.modo, respuesta,
      resultado: !respuesta ? 'BLANCO' : respuesta === q.correcta ? 'ACIERTO' : 'ERROR',
      finalizacion_id: null
    }];
  });
  if (filas.length !== puntuables.length || !filas.length)
    throw err(503, 'BANCO_NO_DISPONIBLE', 'No se han recuperado todas las preguntas del test.');
  if(planReservasTAG(s)) {
    const items=filas.map(({pregunta_uid,respuesta,resultado})=>({pregunta_uid,respuesta,resultado}));
    const resumen={...resumenSesionTAG(s,items),intentosTAG:items};
    // Un solo PATCH condicional guarda los 50 registros, el resultado y
    // el cierre. Quien pierde la carrera solo lee al ganador persistido.
    // No escribe intentos/progreso en tablas comunes ni necesita SQL nueva.
    if(!Number.isSafeInteger(s.version)||s.version<1)throw err(503,'RESERVAS_NO_VALIDAS','No se ha podido confirmar la versión de la sesión.');
    const filtroVersion='&version=eq.'+s.version;
    const cerradas=await sb(ctx,'PATCH','aula4_test_sesion',{
      query:`?id=eq.${encodeURIComponent(s.id)}&user_id=eq.${safeUser(u)}&estado=eq.EN_CURSO${filtroVersion}`,
      body:{estado:'FINALIZADA',finalizada_en:new Date().toISOString(),resumen,borrador:{},version:s.version+1},
      prefer:'return=representation'
    });
    const ganador=cerradas?.[0]||await getSesion(ctx,u,s.id);
    if(ganador?.estado!=='FINALIZADA')throw err(409,'SESION_ACTUALIZADA','La sesión cambió durante el cierre. Reintenta para recuperar las últimas respuestas guardadas.');
    return snapshotReservasTAG(ganador);
  }
  await sb(ctx, 'POST', 'aula4_test_intento', {
    query: '?on_conflict=sesion_id,pregunta_uid', body: filas,
    prefer: 'resolution=ignore-duplicates,return=minimal'
  });
  const intentos = await getIntentos(ctx, u, s.id);
  if (intentos.length !== filas.length)
    throw err(502, 'CIERRE_INCOMPLETO', 'No se han guardado todos los intentos del test.');
  const ids = '(' + intentos.map(it => '"' + it.pregunta_uid.replace(/[^A-Za-z0-9._-]/g, '') + '"').join(',') + ')';
  const prev = await sb(ctx, 'GET', 'aula4_progreso_pregunta', {
    query: `?select=pregunta_uid,aciertos_seguidos&user_id=eq.${safeUser(u)}&pregunta_uid=in.${encodeURIComponent(ids)}`
  });
  const porId = new Map((prev || []).map(p => [p.pregunta_uid, p]));
  const ahora = new Date().toISOString();
  await sb(ctx, 'POST', 'aula4_progreso_pregunta', {
    query: '?on_conflict=user_id,pregunta_uid',
    body: intentos.map(it => ({
      user_id: u.userId, pregunta_uid: it.pregunta_uid, ultimo_resultado: it.resultado,
      aciertos_seguidos: it.resultado === 'ACIERTO' ? Number(porId.get(it.pregunta_uid)?.aciertos_seguidos || 0) + 1 : 0,
      proximo_repaso_at: null, updated_at: ahora
    })),
    prefer: 'resolution=merge-duplicates,return=minimal'
  });
  const cerradas = await sb(ctx, 'PATCH', 'aula4_test_sesion', {
    query: `?id=eq.${encodeURIComponent(s.id)}&user_id=eq.${safeUser(u)}&estado=eq.EN_CURSO`,
    body: { estado: 'FINALIZADA', finalizada_en: ahora, resumen: resumenDe(intentos), borrador: {} },
    prefer: 'return=representation'
  });
  if (!cerradas?.length) {
    const actual = await getSesion(ctx, u, s.id);
    if (actual?.estado !== 'FINALIZADA') throw err(409, 'SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
  }
  return intentos;
}

async function finalizar(ctx, u, s, { respuestas = null } = {}) {
  if (!['EN_CURSO','FINALIZADA'].includes(s.estado)) throw err(409, 'SESION_NO_ACTIVA', 'Sesión no disponible.');
  if (s.estado === 'FINALIZADA') return intentosSesion(ctx, u, s);
  const borrador = { ...(s.borrador || {}) };
  if (s.modo !== 'simulacro' && respuestas && typeof respuestas === 'object') for (const [k, v] of Object.entries(respuestas)) if (v !== null && v !== undefined && v !== '') borrador[k] = v;
  if (['test_aleatorio','simulacro','repaso_errores'].includes(s.modo)) return finalizarPorLotes(ctx, u, s, borrador);
  const uids = s.preguntas_uid || [];
  for (const uid of uids) {
    const v = borrador[uid];
    const letra = Number.isInteger(v) ? ['A', 'B', 'C', 'D'][v] : (typeof v === 'string' ? v.toUpperCase() : null);
    if (!POR_ID.has(uid)) continue;
    await guardarIntento(ctx, u, s, uid, letra || null);
  }
  const intentos = await getIntentos(ctx, u, s.id);
  await sincronizarProgreso(ctx, u, intentos);
  await sb(ctx, 'PATCH', 'aula4_test_sesion', {
    query: `?id=eq.${encodeURIComponent(s.id)}&user_id=eq.${safeUser(u)}&estado=eq.EN_CURSO`,
    body: { estado: 'FINALIZADA', finalizada_en: new Date().toISOString(), resumen: resumenDe(intentos), borrador: {} },
    prefer: 'return=minimal'
  });
  return intentos;
}

function detalleDe(intentos, explicaciones = new Map()) {
  return intentos.map((it) => {
    const q = POR_ID.get(it.pregunta_uid);
    if (!q) return null;
    const elegida = indexLetra(it.respuesta);
    const exp = explicaciones.get(it.pregunta_uid);
    return {
      ...vista(q, true), opcion: elegida, respuesta: indexLetra(q.correcta), resultado: it.resultado,
      elegida: it.respuesta, letraCorrecta: q.correcta, esCorrecta: it.resultado === 'ACIERTO',
      explicacion: exp?.explicacion || '',
      explicacionEstado: exp ? (exp.estado || 'VALIDADA') : 'PENDIENTE',
      referenciaNormativa: exp?.referencia_normativa || ''
    };
  }).filter(Boolean);
}

/* ---- Formatos de respuesta compatibles con las seis fichas ---- */
function sesionAula(s, { final = false } = {}) {
  const uids = s.preguntas_uid || [];
  const plan=planReservasTAG(s);
  const preguntas = (final&&plan?puntuablesTAG(s):uids).map((id) => POR_ID.get(id)).filter(Boolean).map((q) => vista(q, final));
  const base = {
    id: s.id, estado: final ? 'FINALIZADA' : ['test_aleatorio','simulacro','repaso_errores'].includes(s.modo) && s.estado !== 'EN_CURSO' ? s.estado : 'ABIERTA',
    modo: s.modo === 'test_aleatorio' ? 'test' : s.modo,
    modoCorreccion: s.modo_correccion,
    cantidad: uids.length, total: uids.length,
    creadaEn: s.creada_en, creada_en: s.creada_en,
    finalizadoAt: s.finalizada_en, finalizada_en: s.finalizada_en,
    preguntas, borrador: s.borrador || {}
  };
  if (s.expira_en) base.expiraAt = s.expira_en;
  if (final) Object.assign(base, resumenDe(s.resumen ? [] : []), { resumen: resumenPublicoTAG(s) });
  if(plan){base.reservasPractica=true;base.cantidad=50;base.total=50;if(final){base.reservasTAG=plan;base.borrador={};}}
  return base;
}
function sesionF1(s, intentos = []) {
  const uids = s.preguntas_uid || [];
  const respondidas = new Map(intentos.map((i) => [i.pregunta_uid, i]));
  const preguntas = uids.map((id) => {
    const q = POR_ID.get(id);
    if (!q) return null;
    const it = respondidas.get(id);
    return { ...vista(q, Boolean(it) && (s.modo_correccion === 'GUIADO' || s.estado === 'FINALIZADA')), idPregunta: id, opciones: ['A', 'B', 'C', 'D'].map((letra, i) => ({ letra, texto: [q.a, q.b, q.c, q.d][i] })).filter(o => String(o.texto || '').trim() !== ''), procedenciaLabel: ({OFICIAL_DEFINITIVA:'Examen · clave definitiva',OFICIAL_PROVISIONAL:'Examen · clave no definitiva',ADAPTACION_EDITORIAL:'Adaptación editorial',CLAVE_EDITORIAL_PENDIENTE:'Clave editorial',CREACION_PROPIA:'Elaboración propia'})[q.origen]||'Editorial', esOficial: q.origen_norm === 'EXAMEN_OFICIAL', opcion: it ? it.respuesta : (s.estado === 'EN_CURSO' && s.modo_correccion === 'EXAMEN' ? (s.borrador?.[id] ?? null) : null), resultado: (s.estado === 'FINALIZADA' || s.modo_correccion === 'GUIADO') ? (it?.resultado || null) : null, marcada: false };
  }).filter(Boolean);
  return {
    id: s.id, estado: s.estado, modo: s.modo_correccion,
    cantidad: uids.length, totalRespondidas: preguntas.filter(q => q.opcion != null).length,
    creadaEn: s.creada_en, temas: s.temas || [], procedencia: s.procedencia,
    preguntas
  };
}

async function recuperarF1(ctx, s, intentos) {
  const sesion = sesionF1(s, intentos);
  if (s.modo_correccion !== 'GUIADO' && s.estado !== 'FINALIZADA') return sesion;
  const respondidas = sesion.preguntas.filter(q => q.resultado).map(q => q.idPregunta);
  const explicaciones = await explicacionesPorUid(ctx, respondidas);
  for (const q of sesion.preguntas) {
    if (!q.resultado) continue;
    const exp = explicaciones.get(q.idPregunta);
    q.feedback = { resultado: q.resultado, respuestaCorrecta: q.letraCorrecta, explicacion: exp?.explicacion || '', referenciaNormativa: exp?.referencia_normativa || '' };
  }
  return sesion;
}

async function crearSesion(ctx, u, body) {
  const modoRaw = String(body.modo || 'test_tema');
  const modo = ({ test: 'test_aleatorio', test_tema: 'test_tema', test_aleatorio: 'test_aleatorio', simulacro: 'simulacro', repaso_errores: 'repaso_errores' })[modoRaw] || 'test_tema';
  const temas = Array.isArray(body.temas) ? body.temas.map(Number) : (body.temaId ? [Number(body.temaId)] : []);
  if(temas.some(t=>!Number.isInteger(t)||t<1||t>35)) throw err(400,'TEMA_NO_VALIDO','Tema no válido.');
  const cantidad = Math.max(1, Math.min(60, Number(body.cantidad || 10) | 0));
  const reservasPractica=body.reservasPractica===true;
  if(reservasPractica&&(modo!=='simulacro'||cantidad!==50))throw err(400,'RESERVAS_NO_VALIDAS','El entrenamiento de reservas está disponible solo en el formato completo de 50 preguntas.');
  const cantidadBanco=reservasPractica?55:cantidad;
  const procedencia = ['EXAMEN_OFICIAL', 'CREACION_PROPIA'].includes(String(body.procedencia || '').toUpperCase()) ? String(body.procedencia).toUpperCase() : 'AMBAS';
  const evitar = body.evitarRepetidas !== false;
  const modoCorreccion = reservasPractica ? 'EXAMEN' : body.modoCorreccion === 'GUIADO' ? 'GUIADO' : (modo === 'simulacro' || body.examen === true || body.modoCorreccion === 'EXAMEN' ? 'EXAMEN' : (['EXAMEN'].includes(String(body.modo || '').toUpperCase()) ? 'EXAMEN' : 'GUIADO'));

  let preguntas;
  if (modo === 'repaso_errores') {
    // Solo errores/blancos registrados de la propia cuenta. Un ID del cliente
    // no autoriza a obtener una pregunta arbitraria del banco.
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))].slice(0,60) : [];
    const errs = await sbAll(ctx,'aula4_progreso_pregunta', `?select=pregunta_uid&user_id=eq.${safeUser(u)}&ultimo_resultado=in.(ERROR,BLANCO)&order=updated_at.desc,pregunta_uid.asc`);
    const propios=new Set((errs||[]).map(r=>r.pregunta_uid));
    const elegidos=ids.length?ids.filter(id=>propios.has(id)):[...propios];
    preguntas=elegidos.map(id=>POR_ID.get(id)).filter(Boolean).slice(0,cantidad);
    if (!preguntas.length) throw err(400, 'SIN_ERRORES', 'No tienes errores pendientes para repasar.');
  } else {
    const vistos = new Set();
    if (evitar) {
      const prev = await sbAll(ctx,'aula4_progreso_pregunta', `?select=pregunta_uid&user_id=eq.${safeUser(u)}&order=pregunta_uid.asc`);
      for (const r of prev || []) vistos.add(r.pregunta_uid);
    }
    preguntas = seleccionar({ temas, cantidad:cantidadBanco, procedencia, evitar, vistos, equilibrada: body.seleccion !== 'azar', soloABCD: modo==='simulacro' });
  }
  if(modo==='simulacro'&&preguntas.length!==cantidadBanco) throw err(400,'BANCO_INSUFICIENTE','No hay suficientes preguntas con cuatro alternativas válidas para esos filtros. Elige menos preguntas o más temas.');
  if (!preguntas.length) throw err(400, 'SIN_PREGUNTAS', 'No hay preguntas disponibles con esos filtros.');
  // Cargar el test existente, responder y finalizar no consumen el cupo.
  // El límite se comprueba antes de abandonar cualquier sesión anterior.
  await consumirLimite(ctx,'test_inicio',u.userId);
  await consumirLimite(ctx,'test_preguntas',u.userId,preguntas.length);


  const ahora = Date.now();
  const duracion = modo==='simulacro' && cantidad===50 ? 60 : Math.max(1, Math.min(60, Number(body.duracionMinutos || cantidad) | 0));
  const payload = {
    user_id: u.userId, modo, modo_correccion: modoCorreccion, estado: 'EN_CURSO',
    temas, procedencia, cantidad_solicitada: reservasPractica?50:preguntas.length,
    preguntas_uid: preguntas.map((q) => q.id), cursor: 0, version: 1,
    creada_en: new Date(ahora).toISOString(), actualizada_en: new Date(ahora).toISOString(),
    resumen: reservasPractica?{reservasTAG:{version:1,anuladas:barajar(Array.from({length:50},(_,i)=>i+1)).slice(0,Math.floor(Math.random()*6)).sort((a,b)=>a-b)}}:null, borrador: {},
    expira_en: modo === 'simulacro' ? new Date(ahora + duracion * 60000).toISOString() : null
  };
  await sb(ctx, 'PATCH', 'aula4_test_sesion', {
    query: `?user_id=eq.${safeUser(u)}&estado=eq.EN_CURSO`,
    body: { estado: 'ABANDONADA', abandonada_en: new Date().toISOString(), actualizada_en: new Date().toISOString(), motivo_abandono: 'Nueva sesión iniciada' },
    prefer: 'return=minimal'
  });
  const rows = await sb(ctx, 'POST', 'aula4_test_sesion', { body: payload, prefer: 'return=representation' });
  return rows?.[0];
}

/* ---- Enrutado ---- */
async function handle(ctx) {
  const req = ctx.request;
  const url = new URL(req.url);
  let p = url.pathname.replace(/^\/aulas\/tag\/api/, '').replace(/\/+$/, '') || '/';
  const method = String(req.method || 'GET').toUpperCase();

  if (method === 'GET' && p === '/health') return ok({ estado: env(ctx,'AULA4_ENABLED')==='1'?'ok':'preparacion', aula:4 });
  if(env(ctx,'AULA4_ENABLED')!=='1') throw err(503,'AULA_EN_PREPARACION','Aula 4 está en preparación. Aún no se admiten solicitudes.');
  if (p === '/aula/ruta-diaria') return rutaDiaria({ctx,req,aula:4,sb,requireActiva,consumirLimite,ok,err});

  if (method === 'GET' && p === '/csrf') return ok({ csrf: 'bearer-' + Date.now().toString(36) });

  function redirectAutorizado(req, body) {
    let destino = String(body.redirect_to || '').trim();
    if (!destino) {
      try { destino = new URL(String(req.headers.get('Referer') || '')).origin + '/aulas/tag/'; } catch (_) {}
    }
    if (!destino) destino = new URL(req.url).origin + '/aulas/tag/';
    try {
      const u = new URL(destino);
      const mismoOrigen=u.origin===new URL(req.url).origin;
      const permitido=u.protocol==='https:' && mismoOrigen && u.pathname==='/aulas/tag/' && !u.search && !u.hash;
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
    const destino = redirectAutorizado(req, body) || new URL(req.url).origin + '/aulas/tag/';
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

  // Solicitud de acceso Aula 4: reservar primero la fila y una ruta única.
  // Nunca se sube un objeto si no existe una fila confirmada que lo referencia.
  if (p === '/aula/solicitud' && method === 'GET') {
    const u = await authUser(ctx, req);
    const rows = await sb(ctx, 'GET', 'aula4_solicitud_acceso', { query: `?select=id,email,pedido_amazon,estado,creado_en,actualizado_en,revisado_en,nota_admin,justificante_nombre,justificante_ruta&user_id=eq.${safeUser(u)}&order=creado_en.desc&limit=1` });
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
      const rows = await sb(ctx, 'GET', 'aula4_solicitud_acceso', { query: `?select=id,user_id,estado,pedido_normalizado,justificante_nombre,justificante_ruta,justificante_tipo&user_id=eq.${safeUser(u)}&order=creado_en.desc&limit=1` });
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
        const updated=await sb(ctx,'PATCH','aula4_solicitud_acceso',{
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
            up = await fetch(`${urlBase}/storage/v1/object/aula4-justificantes/${ruta}`, {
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
    const pedidoExistente = await sb(ctx, 'GET', 'aula4_solicitud_acceso', { query: `?select=id,user_id,estado&pedido_normalizado=eq.${encodeURIComponent(pedido_normalizado)}&limit=1` });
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
      const rows = await sb(ctx,'POST','aula4_solicitud_acceso',{body:payload,prefer:'return=representation'});
      sol = Array.isArray(rows) ? rows[0] : rows;
      if (!sol || sol.user_id !== u.userId || sol.pedido_normalizado !== pedido_normalizado || sol.justificante_ruta !== ruta)
        throw err(502,'SOLICITUD_NO_CONFIRMADA','No se ha podido confirmar la solicitud. Inténtalo de nuevo.');
    } catch (e) {
      // Recuperar respuesta perdida o ganador concurrente de UNIQUE. Nunca subir
      // usando la ruta inventada por un INSERT rechazado o aún no confirmado.
      const winner = await leerPropia().catch(()=>null);
      if (winner && winner.pedido_normalizado === pedido_normalizado && ['PENDIENTE','AUTORIZADA'].includes(winner.estado)) return completar(winner, true);
      const other = await sb(ctx,'GET','aula4_solicitud_acceso',{query:`?select=user_id&pedido_normalizado=eq.${encodeURIComponent(pedido_normalizado)}&limit=1`}).catch(()=>null);
      if (Array.isArray(other) && other[0] && other[0].user_id !== u.userId) throw err(409,'PEDIDO_YA_REGISTRADO','Este número de pedido ya tiene una solicitud registrada.');
      throw e;
    }
    return completar(sol, false);
  }

  // Panel de administración (solo administradoras registradas).
  // Métricas agregadas y de solo lectura; el acceso requiere la misma guarda del panel.
  if (p === '/admin/resumen' && method === 'GET') {
    const admin = await requireAdmin(ctx, req);
    const rows = await sb(ctx, 'GET', 'aula4_solicitud_acceso', { query: '?select=id,estado' });
    const pendientes = (rows || []).filter(r => String(r.estado) === 'PENDIENTE').length;
    let altas=null;
    try{altas=await adminResumenAltas(ctx)}catch(_){}
    return ok({ admin: { id: admin.userId }, pendientes, total: (rows || []).length, altas });
  }
  if (p === '/admin/solicitudes' && method === 'GET') {
    await requireAdmin(ctx, req);
    const estado = safeText(url.searchParams.get('estado') || '', 20).toUpperCase();
    const q = safeText(url.searchParams.get('q') || '', 120).toLowerCase();
    const rows = await sb(ctx, 'GET', 'aula4_solicitud_acceso', { query: '?select=id,user_id,email,pedido_amazon,pedido_normalizado,estado,creado_en,actualizado_en,revisado_en,revisado_por,nota_admin,justificante_nombre,justificante_ruta&order=creado_en.desc&limit=500' });
    let list = Array.isArray(rows) ? rows : [];
    if (estado) list = list.filter(r => String(r.estado).toUpperCase() === estado);
    if (q) list = list.filter(r => [r.email,r.pedido_amazon,r.pedido_normalizado,r.estado].some(v => String(v||'').toLowerCase().includes(q)));
    try{list=await adminAnotarPeriodos(ctx,list)}catch(_){}
    return ok({ solicitudes: list });
  }
  if (method === 'GET' && p.startsWith('/admin/justificante/')) {
    await requireAdmin(ctx, req);
    const id = decodeURIComponent(p.split('/').pop() || '');
    const rows = await sb(ctx, 'GET', 'aula4_solicitud_acceso', { query: `?select=id,user_id,justificante_ruta,justificante_nombre,justificante_tipo&id=eq.${encodeURIComponent(id)}&limit=1` });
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
      const rows = await sb(ctx, 'GET', 'aula4_solicitud_acceso', { query: `?select=id,user_id,email,estado,pedido_normalizado,justificante_ruta&id=eq.${encodeURIComponent(id)}&limit=1` });
      const sol = Array.isArray(rows) ? rows[0] : null;
      if (!sol) throw err(404, 'SOLICITUD_NO_ENCONTRADA', 'La solicitud no existe.');
      if (nuevoEstado === 'RECHAZADA') await protegerAdministrador(ctx,sol.user_id);
      if (nuevoEstado === 'AUTORIZADA' && sol.estado !== 'AUTORIZADA') {
        if (!sol.justificante_ruta || !rutaJustificanteValida(sol.justificante_ruta,sol.user_id) || !await recuperarJustificante(ctx,sol.justificante_ruta))
          throw err(409,'JUSTIFICANTE_PENDIENTE','El justificante aún no está cargado. No se puede aprobar la solicitud.');
      }
      await sbRpc(ctx,'aula4_admin_resolver_solicitud',{p_solicitud_id:id,p_admin_id:admin.userId,p_estado:nuevoEstado,p_nota:nota});
      return ok({ solicitud: { ...sol, estado: nuevoEstado }, accion: nuevoEstado });
    }
  }
  {
    const mRev = p.match(/^\/admin\/autorizaciones\/([^/]+)\/revocar$/);
    if (mRev && method === 'POST') {
      const admin = await requireAdmin(ctx, req);
      const userId = decodeURIComponent(mRev[1]);
      await protegerAdministrador(ctx,userId);
      await sbRpc(ctx,'aula4_admin_revocar_acceso',{p_user_id:userId,p_admin_id:admin.userId});
      return ok({ revocado: true, user_id: userId });
    }
  }
  if (p === '/admin/autorizaciones' && method === 'GET') {
    await requireAdmin(ctx, req);
    const rows = await sb(ctx, 'GET', 'aula4_autorizacion', { query: '?select=user_id,estado,origen,created_at,updated_at&order=updated_at.desc&limit=500' });
    return ok({ autorizaciones: Array.isArray(rows) ? rows : [] });
  }

  // Catálogos conceptuales TAG separados de las 1.305 explicaciones de pregunta.
  // Política de acceso y rate limit existentes: nunca divulgar vía ruta pública o caché.
  if (method === 'GET' && ['/aula/temario-visual','/aula/biblioteca-normativa'].includes(p)) {
    const u = await requireActiva(ctx, req);
    await consumirLimite(ctx,'catalogo',u.userId);
    const slug = p === '/aula/temario-visual' ? 'temario-visual' : 'biblioteca-normativa';
    const rows = await sb(ctx,'GET','aula4_catalogo_estudio',{query:'?select=contenido&slug=eq.'+slug+'&limit=1'});
    const c=Array.isArray(rows)&&rows.length===1?rows[0].contenido:null;
    const arr=slug==='temario-visual'?c?.explicaciones:c?.normas;
    const allThemes=Array.isArray(c?.temas)&&c.temas.length===35&&c.temas.every((t,i)=>t?.id===i+1);
    const validFichas=slug!=='temario-visual'||(Array.isArray(arr)&&arr.length>=216&&arr.length<=350&&new Set(arr.map(e=>e?.id)).size===arr.length&&arr.every(e=>typeof e?.id==='string'&&e.id.startsWith('tag-a1-')&&e.aula===4&&e.nivelOposicion==='A1'&&Number.isInteger(e.tema)&&e.tema>=1&&e.tema<=35)&&allThemes&&c.temas.every(t=>Number.isInteger(t.numExplicaciones)&&t.numExplicaciones>0&&t.numExplicaciones===arr.filter(e=>e.tema===t.id).length));
    if (!c || c.version!==1 || c.aula!==4 || c.nivel!=='A1' || !Array.isArray(arr) || arr.length<1 || !allThemes || !validFichas) throw err(503,'CATALOGO_NO_DISPONIBLE','El catálogo no está disponible todavía.');
    return ok({contenido:c,...(slug==='temario-visual'?{usuarioId:u.userId}:{})});
  }

  // Fichas editoriales separadas, privadas: nunca se sirven desde archivos estáticos.
  // El catálogo no depende del banco de tests y exige autorización ACTIVA en cada lectura.
  if (method === 'GET' && ['/aula/te-explicamos','/aula/normativa'].includes(p)) {
    const u = await requireActiva(ctx, req);
    const tema=Number(url.searchParams.get('tema'));
    if(!Number.isInteger(tema)||tema<1||tema>35) throw err(400,'TEMA_NO_VALIDO','Selecciona un tema.');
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
    const rows=await sb(ctx,'GET','aula4_autorizacion',{query:`?select=user_id,estado&user_id=eq.${safeUser(u)}&limit=1`});
    if(!Array.isArray(rows)) throw err(503,'ACCESO_NO_VERIFICADO','No se pudo verificar el acceso.');
    const autorizado=rows.length===1 && rows[0].estado==='ACTIVA';
    // Metadato exclusivamente informativo. No concede ni quita acceso.
    const trial = autorizado && env(ctx,'AULA4_TRIAL_INFO')==='1'
      ? await leerTrialInformativo(ctx,u) : null;
    return ok({autenticado:true,autorizado,usuario:{id:u.userId,email:u.email},...(trial?{trial}:{}),...(autorizado?{}:{error:{code:'NO_AUTORIZADO',message:'Tu cuenta no tiene acceso activo a Aula 4.'}})});
  }

  // Todas las rutas de contenido necesitan el banco definitivo, siempre en servidor.
  // Verificar la identidad y el permiso antes de consultar el banco.
  // Las rutas desconocidas no cargan las 1.305 preguntas.
  const esRutaBanco=['/aula','/catalogo','/aula/progreso','/aula/errores','/aula/test','/sesion','/sesion/activa'].includes(p)
    || /^\/aula\/errores\/[^/]+$/.test(p)
    || /^\/aula\/test\/[^/]+(?:\/(responder|guardar|finalizar|abandonar))?$/.test(p)
    || /^\/sesion\/[^/]+\/(responder|finalizar|abandonar)$/.test(p);
  if(!esRutaBanco) throw err(404,'NO_ENCONTRADO','Ruta no encontrada.');
  const u=await requireActiva(ctx,req);
  if(p==='/aula/progreso'&&method==='POST') return ok({sincronizado:true});
  await cargarBanco(ctx);

  if (p === '/aula' && method === 'GET') {
    return ok({ banco: { total: CATALOGO.length, totalComercial: CATALOGO.length, checksum: 'definitivo-1305', privado: true } });
  }

  if (p === '/catalogo' && method === 'GET') {
    const temas = [...new Set(CATALOGO.map((q) => q.tema_id))].sort((a, b) => a - b).map((n) => {
      const qs = CATALOGO.filter((q) => q.tema_id === n);
      return { id: n, tema_id: n, nombre: qs[0].tema, tema: qs[0].tema, total: qs.length, oficiales: qs.filter((q) => q.origen_norm === 'EXAMEN_OFICIAL').length, propias: qs.filter((q) => q.origen_norm !== 'EXAMEN_OFICIAL').length };
    });
    return ok({ total: CATALOGO.length, temas, catalogo: { totalPreguntas: CATALOGO.length, temas: temas.map(t => ({ ...t, porProcedencia: { EXAMEN_OFICIAL: t.oficiales, CREACION_PROPIA: t.propias } })), cantidades: [10, 20, 30, 40, 50, 60], esMuestraLocal: false } });
  }

  if (p === '/aula/progreso' && method === 'GET') {
    const filas = await sbAll(ctx,'aula4_progreso_pregunta', `?select=pregunta_uid,ultimo_resultado,aciertos_seguidos,updated_at&user_id=eq.${safeUser(u)}&order=updated_at.desc,pregunta_uid.asc`);
    const sesiones = await sb(ctx, 'GET', 'aula4_test_sesion', { query: `?select=id,modo,modo_correccion,estado,temas,cantidad_solicitada,creada_en,finalizada_en,resumen&user_id=eq.${safeUser(u)}&order=creada_en.desc&limit=200` });
    const historial = (sesiones || []).filter((s) => s.estado === 'FINALIZADA').map((s) => ({
      id: s.id, modo: s.modo === 'test_aleatorio' ? 'test' : s.modo,
      cantidad: s.cantidad_solicitada, finalizadoAt: s.finalizada_en, ...(s.modo==='simulacro'&&s.resumen?.reservasTAG?.version===1?{reservasPractica:true,puntosTAG:s.resumen.puntosTAG}:{}),
      aciertos: s.resumen?.aciertos || 0, fallos: s.resumen?.fallos || 0, errores: s.resumen?.errores || 0,
      blancos: s.resumen?.blancos || 0, puntuacion: s.resumen?.puntuacion || 0
    }));
    const porPregunta = {};
    const pendientes = [];
    for (const f of filas || []) {
      porPregunta[f.pregunta_uid] = f;
      if (f.ultimo_resultado === 'ERROR' || f.ultimo_resultado === 'BLANCO') {
        const q = POR_ID.get(f.pregunta_uid);
        pendientes.push({ id: f.pregunta_uid, idPregunta: f.pregunta_uid, pregunta_uid: f.pregunta_uid, enunciado: q?.pregunta || '', tema_id: q?.tema_id || null, ultimo_resultado: f.ultimo_resultado, updated_at: f.updated_at });
      }
    }
    const resumen = resumenDe((filas || []).map(x=>({resultado:x.ultimo_resultado})));
    const marks=await sbAll(ctx,'aula4_marcada',`?select=pregunta_uid,marcada,updated_at&user_id=eq.${safeUser(u)}&marcada=eq.true&order=pregunta_uid.asc`);
    const marcadas=marks.map(m=>{const q=POR_ID.get(m.pregunta_uid);return {idPregunta:m.pregunta_uid,temaNombre:q?.tema||'',enunciado:q?.pregunta||'',marcadaAt:m.updated_at};});
    const porTema=Object.values((filas||[]).reduce((a,r)=>{const q=POR_ID.get(r.pregunta_uid);if(!q)return a;const t=a[q.tema_id] ||= {temaId:q.tema_id,nombre:q.tema,total:0,aciertos:0,errores:0,blancos:0};t.total++;t[r.ultimo_resultado==='ACIERTO'?'aciertos':r.ultimo_resultado==='ERROR'?'errores':'blancos']++;return a;},{}));
    const porModalidad = {};
    for (const h of historial) { const k = h.modo; if (!porModalidad[k]) porModalidad[k] = { sesiones: 0 }; porModalidad[k].sesiones++; }
    return ok({ progreso: {
      por_pregunta: porPregunta, porPregunta, por_modalidad: porModalidad, sesiones: historial,
      pendientesRepaso: pendientes, errores_pendientes: pendientes, marcadas,porTema,aciertos:resumen.aciertos,errores:resumen.errores,blancos:resumen.blancos,
      totales: { preguntas_distintas: (filas || []).length, aciertos: resumen.aciertos, errores: resumen.errores, blancos: resumen.blancos },
      resumen
    }, sincronizado: true });
  }

  if (p === '/aula/errores' && method === 'GET') {
    const filas = await sbAll(ctx,'aula4_progreso_pregunta', `?select=pregunta_uid,ultimo_resultado,aciertos_seguidos,updated_at&user_id=eq.${safeUser(u)}&ultimo_resultado=in.(ERROR,BLANCO)&order=updated_at.desc,pregunta_uid.asc`);
    const errores = (filas || []).map((f) => {
      const q = POR_ID.get(f.pregunta_uid);
      return { id: f.pregunta_uid, idPregunta: f.pregunta_uid, pregunta_uid: f.pregunta_uid, tema_id: q?.tema_id || null, tema: q?.tema || '', enunciado: q?.pregunta || '', opciones: q ? opcionesDe(q) : [], ultimo_resultado: f.ultimo_resultado, estado: 'pendiente', updated_at: f.updated_at };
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
    const filas = await sb(ctx, 'GET', 'aula4_test_intento', {
      query: `?select=respuesta,resultado,respondida_en,modo,sesion:aula4_test_sesion!aula4_intento_owner_fk!inner(estado)&user_id=eq.${safeUser(u)}&pregunta_uid=eq.${encodeURIComponent(uid)}&resultado=in.(ERROR,BLANCO)&sesion.estado=eq.FINALIZADA&order=respondida_en.desc&limit=1`
    });
    const it = filas?.[0];
    const q = POR_ID.get(uid);
    if (!it || it.sesion?.estado !== 'FINALIZADA' || !q)
      throw err(404, 'ERROR_NO_ENCONTRADO', 'La corrección estará disponible al finalizar el test en el que fallaste esta pregunta.');
    const expRows = await sb(ctx, 'GET', 'aula4_explicaciones_f1', {
      query: `?select=explicacion,referencia_normativa,url_oficial,estado&pregunta_uid=eq.${encodeURIComponent(uid)}&estado=in.(VALIDADA,APROBADA)&limit=1`
    });
    const exp = expRows?.[0];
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
    const body=await req.json().catch(() => ({}));
    if(body.reservasPractica===true)throw err(400,'RESERVAS_NO_VALIDAS','Abre la ficha de simulacros.');
    const s = await crearSesion(ctx, u, body);
    const intentos = await getIntentos(ctx, u, s.id);
    return ok({ sesion: sesionF1(s, intentos), abandonadas: [], aviso: '' });
  }
  if (p === '/sesion/activa' && method === 'GET') {
    const filas = await sb(ctx, 'GET', 'aula4_test_sesion', { query: `?select=*&user_id=eq.${safeUser(u)}&estado=eq.EN_CURSO&order=creada_en.desc&limit=1` });
    if (!filas?.[0]||planReservasTAG(filas[0])) return ok({ sesion: null });
    return ok({ sesion: await recuperarF1(ctx, filas[0], await getIntentos(ctx, u, filas[0].id)) });
  }

  let m = p.match(/^\/aula\/test\/([^/]+)(?:\/(responder|guardar|finalizar|abandonar))?$/);
  if (m) {
    const s = await getSesion(ctx, u, decodeURIComponent(m[1]));
    if (!s) throw err(404, 'SESION_NO_ENCONTRADA', 'Sesión no encontrada.');
    const accion = m[2] || '';

    if (!accion && method === 'GET') {
      const intentos = await intentosSesion(ctx, u, s);
      if (s.estado === 'FINALIZADA') {
        const explicaciones = await explicacionesPorUid(ctx, intentos.map(i => i.pregunta_uid));
        return ok({ sesion: { ...sesionAula(s, { final: true }), aciertos: s.resumen?.aciertos || 0, fallos: s.resumen?.fallos || 0, blancos: s.resumen?.blancos || 0, resumen: resumenPublicoTAG(s), preguntas: ordenDetalleReservas(s,detalleDe(intentos, explicaciones)) } });
      }
      return ok({ sesion: sesionAula(s), servidorAt: new Date().toISOString() });
    }

    if (accion === 'guardar' && method === 'POST') {
      if (s.estado !== 'EN_CURSO') throw err(409, 'SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
      if (s.expira_en && Date.parse(s.expira_en) <= Date.now()) {
        await finalizar(ctx, u, s);
        throw err(409, 'TIEMPO_AGOTADO', 'El tiempo del simulacro ha terminado.');
      }
      const body = await req.json().catch(() => ({}));
      const uid = String(body.preguntaId || body.idPregunta || body.pregunta_uid || '').trim();
      if (!uid || !(s.preguntas_uid || []).includes(uid)) throw err(400, 'PREGUNTA_NO_VALIDA', 'Pregunta no válida para esta sesión.');
      const v = body.opcion;
      if(planReservasTAG(s)&&v!==null&&(!Number.isInteger(v)||v<0||v>3))throw err(400,'OPCION_NO_VALIDA','Selecciona una de las cuatro opciones o deja en blanco.');
      const borrador = { ...(s.borrador || {}) };
      if (v === null || v === undefined || v === '') delete borrador[uid]; else borrador[uid] = v;
      const entrenamiento=planReservasTAG(s);
      if(entrenamiento&&(!Number.isSafeInteger(s.version)||s.version<1))throw err(503,'RESERVAS_NO_VALIDAS','No se ha podido confirmar la versión de la sesión.');
      const guardado=await sb(ctx, 'PATCH', 'aula4_test_sesion', { query: `?id=eq.${encodeURIComponent(s.id)}&user_id=eq.${safeUser(u)}${entrenamiento?'&estado=eq.EN_CURSO&version=eq.'+s.version:''}`, body: { borrador, cursor: Number(body.cursor || 0), actualizada_en: new Date().toISOString(), ...(entrenamiento?{version:s.version+1}:{}) }, prefer: entrenamiento?'return=representation':'return=minimal' });
      if(entrenamiento&&!guardado?.length)throw err(409,'SESION_ACTUALIZADA','La sesión ha cambiado. Reanuda el simulacro para recuperar tus respuestas guardadas.');
      return ok({ guardado: true, servidorAt: new Date().toISOString() });
    }

    if (accion === 'responder' && method === 'POST') {
      if(planReservasTAG(s))throw err(405,'OPERACION_NO_VALIDA','En simulacros con reservas, guarda las respuestas sin corregir.');
      if (s.estado !== 'EN_CURSO') throw err(409, 'SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
      const body = await req.json().catch(() => ({}));
      const uid = String(body.idPregunta || body.pregunta_uid || body.preguntaId || '').trim();
      if (!uid || !(s.preguntas_uid || []).includes(uid)) throw err(400, 'PREGUNTA_NO_VALIDA', 'Pregunta no válida para esta sesión.');
      const raw = body.opcion;
      const letra = Number.isInteger(raw) ? ['A', 'B', 'C', 'D'][raw] : String(raw || '').toUpperCase();
      const r = await guardarIntento(ctx, u, s, uid, letra || null);
      const q = POR_ID.get(uid);
      if (s.modo_correccion === 'EXAMEN') return ok({ registrada: true, resultado: { idPregunta: uid, esCorrecta: null, letraCorrecta: null } });
      let exp = null;
      try {
        const filas = await sb(ctx, 'GET', 'aula4_explicaciones_f1', { query: `?select=explicacion,referencia_normativa,estado&pregunta_uid=eq.${encodeURIComponent(uid)}&estado=in.(VALIDADA,APROBADA)&limit=1` });
        exp = filas?.[0] || null;
      } catch (_) { console.error('[aula4] explicación no disponible'); }
      return ok({ registrada: true, resultado: { idPregunta: uid, resultado: r.resultado, esCorrecta: r.resultado === 'ACIERTO', letraCorrecta: r.correcta, correcta: r.correcta, explicacion: exp?.explicacion || '', explicacionEstado: exp ? (exp.estado || 'VALIDADA') : 'PENDIENTE', referenciaNormativa: exp?.referencia_normativa || '' } });
    }

    if (accion === 'abandonar' && method === 'POST') return abandonarSesion(ctx, u, s);
    if (accion === 'finalizar' && method === 'POST') {
      const body = accion === 'finalizar' ? await req.json().catch(() => ({})) : {};
      const intentos = await finalizar(ctx, u, s, { respuestas: body.respuestas || null });
      const explicaciones = await explicacionesPorUid(ctx, intentos.map(i => i.pregunta_uid));
      const detalle = ordenDetalleReservas(s,detalleDe(intentos, explicaciones));
      const resumen = planReservasTAG(s)?resumenSesionTAG(s,intentos):resumenDe(intentos);
      if(s.modo==='simulacro'&&!planReservasTAG(s)){resumen.puntosTAG=Number((resumen.aciertos-0.25*resumen.errores).toFixed(2));resumen.aptoTAG=resumen.total===50?resumen.puntosTAG>=25:null;}
      return ok({
        sesion: { ...sesionAula(s, { final: true }), estado: 'FINALIZADA', resumen, aciertos: resumen.aciertos, fallos: resumen.fallos, blancos: resumen.blancos },
        resultado: { id: s.id, estado: 'FINALIZADA', modo: s.modo === 'test_aleatorio' ? 'test' : s.modo, preguntas: detalle, ...resumen, reglas: { nota: s.modo==='simulacro' ? `Puntuación TAG: ${resumen.puntosTAG} de ${resumen.total}. Cada error resta 0,25. ${resumen.aptoTAG===null?'Práctica parcial.':resumen.aptoTAG?'Umbral de práctica superado.':'Por debajo de 25 puntos.'}` : `Nota de práctica ${resumen.nota} sobre 10.` } },
        resumen, sincronizado: true, ...(planReservasTAG(s)?{progresoPreguntas:false}:{}), detalle
      });
    }
  }

  m = p.match(/^\/sesion\/([^/]+)\/(responder|finalizar|abandonar)$/);
  if (m) {
    const s = await getSesion(ctx, u, decodeURIComponent(m[1]));
    if (!s) throw err(404, 'SESION_NO_ENCONTRADA', 'Sesión no encontrada.');
    if(planReservasTAG(s))throw err(405,'OPERACION_NO_VALIDA','Abre la ficha de simulacros para gestionar esta sesión.');
    if (m[2] === 'responder' && method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const uid = String(body.idPregunta || body.pregunta_uid || '').trim();
      const raw = body.opcion;
      const letra = Number.isInteger(raw) ? ['A', 'B', 'C', 'D'][raw] : String(raw || '').toUpperCase();
      if (s.estado !== 'EN_CURSO') throw err(409, 'SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
      if (!(s.preguntas_uid || []).includes(uid)) throw err(400, 'PREGUNTA_NO_VALIDA', 'Pregunta no válida para esta sesión.');
      if(typeof body.marcada==='boolean' && body.opcion===undefined){
        await sb(ctx,'POST','aula4_marcada',{query:'?on_conflict=user_id,pregunta_uid',body:{user_id:u.userId,pregunta_uid:uid,marcada:body.marcada,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
        return ok({registrada:true,marcada:body.marcada});
      }
      if (!['A','B','C','D'].includes(letra)) throw err(400, 'OPCION_NO_VALIDA', 'Selecciona una opción válida.');
      if (s.modo_correccion === 'EXAMEN') {
        const borrador = { ...(s.borrador || {}), [uid]: letra };
        const filas = await sb(ctx, 'PATCH', 'aula4_test_sesion', {
          query: `?id=eq.${encodeURIComponent(s.id)}&user_id=eq.${safeUser(u)}&estado=eq.EN_CURSO`,
          body: { borrador, actualizada_en: new Date().toISOString() },
          prefer: 'return=representation'
        });
        if (!filas?.length) throw err(409, 'SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
        return ok({ registrada: true, resultado: null });
      }
      const r = await guardarIntento(ctx, u, s, uid, letra);
      const intentos = await getIntentos(ctx, u, s.id);
      const registrado = intentos.find(i => i.pregunta_uid === uid);
      if (!registrado) throw err(502, 'INTENTO_NO_DISPONIBLE', 'No se ha podido recuperar la respuesta registrada.');
      let explicacion = null;
      try {
        const filas = await sb(ctx, 'GET', 'aula4_explicaciones_f1', { query: `?select=explicacion,referencia_normativa&pregunta_uid=eq.${encodeURIComponent(uid)}&estado=in.(VALIDADA,APROBADA)&limit=1` });
        explicacion = filas?.[0] || null;
      } catch (_) { console.error('[aula4] explicación no disponible'); }
      return ok({ registrada: true, resultado: { resultado: registrado.resultado, respuestaCorrecta: r.correcta, esCorrecta: registrado.resultado === 'ACIERTO', explicacion: explicacion?.explicacion || '', referenciaNormativa: explicacion?.referencia_normativa || '' } });
    }
    if (method === 'POST' && m[2] === 'abandonar') return abandonarSesion(ctx, u, s);
    if (method !== 'POST' || m[2] !== 'finalizar') throw err(405, 'OPERACION_NO_VALIDA', 'Operación no disponible.');
    if (!['EN_CURSO','FINALIZADA'].includes(s.estado)) throw err(409, 'SESION_NO_ACTIVA', 'Sesión no disponible.');
    const intentos = await finalizar(ctx, u, s);
    const sesion = sesionF1({ ...s, estado: 'FINALIZADA' }, intentos);
    const explicaciones = await explicacionesPorUid(ctx, sesion.preguntas.map(q => q.idPregunta));
    const detalle = sesion.preguntas.map(q => {
      const exp = explicaciones.get(q.idPregunta);
      return { idPregunta: q.idPregunta, opcion: q.opcion, resultado: q.resultado, respuestaCorrecta: q.letraCorrecta, explicacion: exp?.explicacion || '', referenciaNormativa: exp?.referencia_normativa || '' };
    });
    return ok({ resumen: { ...resumenDe(intentos), detalle }, sesion, sincronizado: true });
  }

  throw err(404, 'NO_ENCONTRADO', 'Ruta no encontrada.');
}

// Altas: solo tras requireAdmin; los registros son exclusivamente informativos.
async function adminResumenAltas(ctx) {
  const total={registradas:0,activas:0,prorrogadas:0,proximas7:0,sin_acceso:0,ultimo_alta:null,proximo_vencimiento:null};
  let last=''; const now=Date.now(), next=now+7*86400000;
  for(let page=0;page<100;page++){
    const rows=await sb(ctx,'GET','aula4_trial_access',{query:'?select=user_id,activation_at,trial_end&order=user_id.asc&limit=100'+(last?'&user_id=gt.'+encodeURIComponent(last):'')});
    if(!Array.isArray(rows)||rows.length>100)throw Error('Datos no disponibles');
    if(!rows.length)return total;
    if(rows.some(r=>!r.user_id||!(/^[0-9a-f-]{36}$/i.test(r.user_id))))throw Error('Datos no disponibles');
    const auth=await sb(ctx,'GET','aula4_autorizacion',{query:'?select=user_id,estado&user_id=in.('+rows.map(r=>r.user_id).join(',')+')&limit=100'});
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
    const rows=await sb(ctx,'GET','aula4_trial_access',{query:'?select=solicitud_id,activation_at,trial_end&solicitud_id=in.('+ids.slice(i,i+50).join(',')+')&limit=50'});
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
    if (!e.status) console.error('[aula4] error no controlado', e);
    const response=bad(e.status || 500, e.code || 'ERROR_INTERNO', e.publicMessage || 'No se ha podido completar la operación.');
    if(e.status===429&&e.retryAfter) response.headers.set('Retry-After',String(e.retryAfter));
    return response;
  }
}
