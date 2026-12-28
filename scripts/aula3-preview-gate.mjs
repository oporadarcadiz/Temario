// Temporary isolated preview only. Never merge into production.
import {assets} from "./aula3-preview-assets.generated.mjs";
const EXPECTED_SHA256 = '23e3b42fd7776aa2b34ec2a8c6165e5ebdbaa5a74321bb7f5c8ea9576bc04fea';
const COOKIE='__Host-aula3-preview';
const EXPIRES_AT=Date.parse('2026-12-29T23:00:00Z'); // 30 Dec 00:00 Europe/Madrid
const HEADER={'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
export function previewHost(request) {
 const u=new URL(request.url);
 return u.protocol==='https:' && /^[a-z0-9-]+\.oporadar-cadiz\.pages\.dev$/.test(u.hostname);
}
function denied(status=404) {return new Response('Vista privada de prueba de Aula 3.',{status,headers:{...HEADER,'Content-Type':'text/plain; charset=utf-8'}})}
function challenge(){return new Response('Vista privada. Introduce las credenciales de prueba.',{status:401,headers:{...HEADER,'Content-Type':'text/plain; charset=utf-8','WWW-Authenticate':'Basic realm="Aula 3 privada", charset="UTF-8"'}})}
async function validToken(candidate) {
 if(Date.now()>=EXPIRES_AT||!/^[A-Za-z0-9_-]{43}$/.test(candidate||''))return false;
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(candidate)));
 const hex=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
 let diff=0;for(let i=0;i<64;i++) diff|=hex.charCodeAt(i)^EXPECTED_SHA256.charCodeAt(i);
 return diff===0;
}
function fromCookie(r) {
 const items=String(r.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
 return items.length===1?items[0].slice(COOKIE.length+1):'';
}
function fromBasic(r) {
 const x=String(r.headers.get('Authorization')||'').match(/^Basic ([A-Za-z0-9+/=]+)$/i);
 if(!x)return '';
 try{const p=atob(x[1]);return p.startsWith('rosa:')?p.slice(5):''}catch{return ''}
}
export async function previewAuthorized(r){return previewHost(r)&&(await validToken(fromCookie(r))||await validToken(fromBasic(r)))}
function pathOf(r){try{const p=decodeURIComponent(new URL(r.url).pathname);return p.includes('%')||p.includes('\\')||p.includes('\0')?'':p.replace(/\/{2,}/g,'/')}catch{return ''}}
const MIME={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',mjs:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',webmanifest:'application/manifest+json',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg'};
function staticResponse(p,method){
 if(p==='/acceso/aula-3'||p==='/aulas/auxiliar')p='/aulas/auxiliar/';
 if(p==='/admin-aulas')p='/admin-aulas/';
 if(p.endsWith('/'))p+='index.html';
 else if(!Object.hasOwn(assets,p)&&Object.hasOwn(assets,p+'/index.html'))p+='/index.html';
 const value=assets[p];
 if(!value)return denied();
 const type=MIME[p.split('.').pop()]||'application/octet-stream';
 return new Response(method==='HEAD'?null:Uint8Array.from(atob(value),c=>c.charCodeAt(0)),{headers:{...HEADER,'Content-Type':type}});
}
function restrictedApi(p){return p==='/aulas/auxiliar/api'||p.startsWith('/aulas/auxiliar/api/')}
function allowedStatic(p){
 return (p==='/aulas/auxiliar'||p.startsWith('/aulas/auxiliar/')||p==='/admin-aulas'||p.startsWith('/admin-aulas/')||p==='/acceso/aula-3'||p.startsWith('/assets/')||p==='/favicon.ico') && !/\/api(?:\/|$)/i.test(p) && !/\.(?:sql|env|zip|pdf|mjs\.map)$/i.test(p);
}
export async function gate(context){
 const r=context.request,p=pathOf(r);
 // If erroneously installed on a primary host, do not introduce new access.
 // Existing non-Aula3 production routes are untouched.
 if(!previewHost(r))return p.startsWith('/aulas/auxiliar')||p.startsWith('/acceso/aula-3')?denied():context.next();
 if(!p)return denied();
 if(Date.now()>=EXPIRES_AT)return denied(410);
 // Temporary preview does not accept ANY mutation or call any other app API.
 if(!['GET','HEAD'].includes(r.method))return denied(405);
 if(!await previewAuthorized(r))return challenge();
 let response;
 if(p==='/'||p==='/acceso/aula-3'||p==='/aulas/auxiliar')response=new Response(null,{status:302,headers:{Location:'/aulas/auxiliar/'}});
 else if(p==='/admin-aulas')response=new Response(null,{status:302,headers:{Location:'/admin-aulas/'}});
 else if(restrictedApi(p))response=await context.next();
 else if(allowedStatic(p))response=staticResponse(p,r.method);
 else return denied();
 const result=new Response(response.body,response);
 for(const [k,v] of Object.entries(HEADER))result.headers.set(k,v);
 result.headers.delete('ETag');result.headers.delete('Last-Modified');result.headers.delete('Age');
 if(!await validToken(fromCookie(r))){
  const token=fromBasic(r);
  if(await validToken(token))result.headers.append('Set-Cookie',COOKIE+'='+token+'; Path=/; Max-Age='+Math.min(900,Math.max(0,Math.floor((EXPIRES_AT-Date.now())/1000)))+'; Secure; HttpOnly; SameSite=Strict');
 }
 return result;
}
