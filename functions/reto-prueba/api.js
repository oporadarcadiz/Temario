import {cleanSubscription, encryptedBody, vapid, b64, enc} from '../lib/reto-push.mjs';
import {TOKEN_SHA256,VAPID_PUBLIC,DEADLINE,ALLOWED_ORIGIN} from './config.mjs';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc(s)));
const hex=x=>Array.from(x,n=>n.toString(16).padStart(2,'0')).join('');
async function validToken(token){if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))return false;const h=hex(await digest(token));let z=0;for(let i=0;i<64;i++)z|=h.charCodeAt(i)^TOKEN_SHA256.charCodeAt(i);return z===0}
async function input(r){const reader=r.body?.getReader();if(!reader)throw Error('input');const chunks=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>8192)throw Error('size');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}const b=new Uint8Array(n);let i=0;for(const c of chunks){b.set(c,i);i+=c.length}return JSON.parse(new TextDecoder().decode(b));}
export async function db(env,fn,data,fetcher=fetch){const base=env.SUPABASE_URL?.replace(/\/+$/,'');if(base!=='https://jtyjdrrxmuppulbekfai.supabase.co'||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('config');const r=await fetcher(base+'/rest/v1/rpc/'+fn,{method:'POST',redirect:'manual',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('db');return r.json()}
export async function dbCheck(env,fetcher=fetch){const base=env.SUPABASE_URL?.replace(/\/+$/,'');if(base!=='https://jtyjdrrxmuppulbekfai.supabase.co'||!env.SUPABASE_SERVICE_ROLE_KEY)return false;const r=await fetcher(base+'/rest/v1/opo_reto_prueba_unica?select=status&limit=1',{method:'GET',redirect:'manual',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY},signal:AbortSignal.timeout(8000)});if(!r.ok)return false;const rows=await r.json();return Array.isArray(rows)&&rows.length===1&&rows[0].status==='ready'}
async function push(sub,token,fetcher=fetch){const ep=sub.endpoint;const privateKey=b64(await digest('opo-reto-prueba-vapid-v1:'+token));const payload={title:'OpoRadar Cádiz · prueba',body:'¡Ha llegado! Este es tu único aviso de prueba de Subalterno.',url:'/reto-prueba/'};const [cipher,authorization]=await Promise.all([encryptedBody(sub,payload),vapid(VAPID_PUBLIC,privateKey,'mailto:oporadarcadiz@gmail.com',ep)]);const r=await fetcher(ep,{method:'POST',redirect:'manual',headers:{Authorization:authorization,'Content-Type':'application/octet-stream','Content-Encoding':'aes128gcm',TTL:'300',Urgency:'high',Topic:'oporadar-prueba-unica'},body:cipher,signal:AbortSignal.timeout(8000)});return [404,410].includes(r.status)?'expired':r.ok?'accepted':'failed'}
export async function handle({request:r,env},{now=()=>Date.now(),rpc=db,send=push,probe=dbCheck}={}){
 const u=new URL(r.url);if(u.origin!==ALLOWED_ORIGIN||r.headers.get('Origin')!==ALLOWED_ORIGIN||r.method!=='POST'||!r.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return json({ok:false,error:'No autorizado'},403);
 if(now()>=Date.parse(DEADLINE))return json({ok:false,error:'Prueba caducada'},410);
 try{const b=await input(r);if(!await validToken(b.token))return json({ok:false,error:'Código no válido'},403);
 if(b.action==='check'){const ready=await probe(env);return json({ok:ready,publicKey:ready?VAPID_PUBLIC:null},ready?200:503)}
 if(b.action!=='send'||b.consent!=='una-unica-prueba-v1')return json({ok:false,error:'Falta consentimiento'},400);
 let sub;try{sub=await cleanSubscription(b.subscription)}catch{return json({ok:false,error:'Suscripción no válida'},400)}
 // The endpoint is never persisted. The DB reserves a single attempt atomically before the one outgoing request.
 if(await rpc(env,'opo_reto_prueba_reservar',{})!==true)return json({ok:false,error:'La prueba ya se utilizó o caducó'},409);
 let status='failed';try{status=await send(sub,b.token)}catch{};if(!['accepted','failed','expired'].includes(status))status='failed';
 try{await rpc(env,'opo_reto_prueba_finalizar',{p_estado:status})}catch{};
 return json({ok:status==='accepted',status,message:status==='accepted'?'Proveedor aceptó el aviso; comprueba el móvil.':'El proveedor no confirmó la entrega; no se repetirá automáticamente.'},status==='accepted'?200:502);
 }catch{return json({ok:false,error:'No se pudo completar la prueba'},503)}
}
export const onRequest=ctx=>handle(ctx);
