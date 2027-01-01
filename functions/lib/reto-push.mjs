const te=new TextEncoder(), td=new TextDecoder();
export const enc=s=>te.encode(s);
export const b64=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export const dec=s=>{if(typeof s!=='string'||!/^[A-Za-z0-9_-]+={0,2}$/.test(s)||s.length>8192)throw Error('base64');const a=s.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(a),c=>c.charCodeAt(0))};
const rand=n=>crypto.getRandomValues(new Uint8Array(n));
const join=(...xs)=>{const a=new Uint8Array(xs.reduce((n,x)=>n+x.length,0));let o=0;for(const x of xs){a.set(x,o);o+=x.length}return a};
const hkdf=async(ikm,salt,info,n)=>new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']),n*8));
const MAC=async(k,s)=>b64(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',dec(k),{name:'HMAC',hash:'SHA-256'},false,['sign']),enc(s)));
export const hash=MAC;
export const createToken=()=>b64(rand(32));
export const DAY_END='2027-02-20';
export const EXAM_DAY='2027-02-21';
export const CONSENT='2027-01-01-v1';
export function madridNow(now=new Date()){
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const p=Object.fromEntries(parts.map(({type,value})=>[type,value]));
 return {date:p.year+'-'+p.month+'-'+p.day,hour:Number(p.hour),minute:Number(p.minute)};
}
export function endpoint(raw){
 if(typeof raw!=='string'||raw.length>2048)throw Error('endpoint');
 const u=new URL(raw);
 const host=u.hostname;
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.search)throw Error('endpoint');
 // Exact vendor hosts and narrow route families. Redirects are NEVER followed.
 const allowed=(host==='fcm.googleapis.com'&&/^\/(fcm\/send|wp)\/[A-Za-z0-9_:.-]+$/.test(u.pathname))||
 (host==='updates.push.services.mozilla.com'&&/^\/wpush\/v[12]\/[A-Za-z0-9_-]+$/.test(u.pathname))||
 (host==='web.push.apple.com'&&/^\/[A-Za-z0-9_:.-]+(?:\/[A-Za-z0-9_:.-]+)*$/.test(u.pathname));
 if(!allowed||u.href!==raw||u.pathname.length<16)throw Error('endpoint');
 return u.href;
}
export async function cleanSubscription(s){
 if(!s||typeof s!=='object'||s.expirationTime!=null&&(!Number.isFinite(s.expirationTime)||s.expirationTime<=Date.now()))throw Error('subscription');
 const ep=endpoint(s.endpoint), pub=dec(s.keys?.p256dh), auth=dec(s.keys?.auth);
 if(pub.length!==65||pub[0]!==4||auth.length!==16)throw Error('keys');
 await crypto.subtle.importKey('raw',pub,{name:'ECDH',namedCurve:'P-256'},false,[]);
 return {endpoint:ep,keys:{auth:b64(auth),p256dh:b64(pub)}};
}
export async function seal(secret,sub,id){
 const key=await crypto.subtle.importKey('raw',dec(secret),'AES-GCM',false,['encrypt']);
 const iv=rand(12);return b64(join(iv,new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc(id)},key,enc(JSON.stringify(sub))))));
}
export async function unseal(secret,blob,id){
 const x=dec(blob);const key=await crypto.subtle.importKey('raw',dec(secret),'AES-GCM',false,['decrypt']);
 return JSON.parse(td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:x.slice(0,12),additionalData:enc(id)},key,x.slice(12))));
}
// RFC 8291 single-record aes128gcm for a short visible notification (RFC 8188).
export async function encryptedBody(subscription,payload){
 const recv=dec(subscription.keys.p256dh), auth=dec(subscription.keys.auth);
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const as=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey));
 const ua=await crypto.subtle.importKey('raw',recv,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=await crypto.subtle.deriveBits({name:'ECDH',public:ua},pair.privateKey,256);
 const ikm=await hkdf(shared,auth,join(enc('WebPush: info\x00'),recv,as),32);
 const salt=rand(16), cek=await hkdf(ikm,salt,enc('Content-Encoding: aes128gcm\x00'),16), nonce=await hkdf(ikm,salt,enc('Content-Encoding: nonce\x00'),12);
 const plaintext=join(enc(JSON.stringify(payload)),Uint8Array.of(2));
 if(plaintext.length>3990)throw Error('payload too big');
 const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
 const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},key,plaintext));
 return join(salt,Uint8Array.of(0,0,16,0,65),as,ct);
}
export async function vapid(publicKey,privateKey,subject,ep,now=Date.now()){
 const p=dec(publicKey),d=dec(privateKey);
 if(p.length!==65||p[0]!==4||d.length!==32||!/^mailto:[^\s@]+@[^\s@]+$/.test(subject))throw Error('vapid config');
 const key=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:b64(p.slice(1,33)),y:b64(p.slice(33)),d:b64(d),ext:true},{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const a=b64(enc(JSON.stringify({typ:'JWT',alg:'ES256'})))+'.'+b64(enc(JSON.stringify({aud:new URL(ep).origin,exp:Math.floor(now/1000)+3600,sub:subject})));
 const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc(a));
 return 'vapid t='+a+'.'+b64(sig)+', k='+publicKey;
}
export async function sendPush(sub,env,fetcher=fetch){
 const ep=endpoint(sub.endpoint);
 const payload={title:'OpoRadar Cádiz · Reto diario',body:'¿Acertarías las dos preguntas de Subalterno de hoy?',url:'/reto-diario/'};
 const [body,authorization]=await Promise.all([encryptedBody(sub,payload),vapid(env.RETO_VAPID_PUBLIC,env.RETO_VAPID_PRIVATE,env.RETO_VAPID_SUBJECT,ep)]);
 const response=await fetcher(ep,{method:'POST',redirect:'error',headers:{Authorization:authorization,'Content-Type':'application/octet-stream','Content-Encoding':'aes128gcm',TTL:'21600',Urgency:'normal',Topic:'oporadar-subalterno'},body,signal:AbortSignal.timeout(8000)});
 if(response.status===404||response.status===410)return 'expired';
 if(response.ok)return 'accepted';
 // no retries even on ambiguous delivery (protect one alert per day).
 return 'failed';
}
