const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mailPattern=/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const res=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
function secretMatch(a,b) { if(typeof b!=='string'||!(/^[a-f0-9]{64}$/.test(b))||typeof a!=='string'||a.length!==b.length)return false; let x=0; for(let i=0;i<b.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i); return x===0; }
export function makeHandler({secret,rpc}) {
 return async(req)=>{
  if(req.method!=='POST')return res({error:'METODO'},405);
  if(!secretMatch(req.headers.get('x-aula4-worker-secret'),secret))return res({error:'NO_AUTORIZADO'},401);
  let body; try{body=await req.json();}catch{return res({error:'PETICION'},400);}
  try{
   if(body?.accion==='reclamar'&&Object.keys(body).length===1){
     const rows=await rpc('aula4_notificacion_reclamar',{});
     if(!Array.isArray(rows)||rows.length>1)throw Error('RESPUESTA');
     if(!rows.length)return res({evento:null});
     const e=rows[0]; if(!idPattern.test(e.evento_id)||!idPattern.test(e.lease_id)||!['SOLICITUD','APROBACION'].includes(e.tipo))throw Error('RESPUESTA');
     if(e.tipo==='APROBACION'&&(typeof e.destinatario!=='string'||!mailPattern.test(e.destinatario)))throw Error('RESPUESTA');
     return res({evento:{id:e.evento_id,lease:e.lease_id,tipo:e.tipo,para:e.tipo==='SOLICITUD'?'oporadarcadiz@gmail.com':e.destinatario}});
   }
   if(body?.accion==='finalizar'&&Object.keys(body).length===4&&idPattern.test(body.id)&&idPattern.test(body.lease)&&['ENVIADA','INCIERTA'].includes(body.estado)){
     const ok=await rpc('aula4_notificacion_finalizar',{p_id:body.id,p_lease:body.lease,p_estado:body.estado});
     return ok===true?res({ok:true}):res({error:'NO_CONFIRMADO'},409);
   }
   return res({error:'PETICION'},400);
  }catch{return res({error:'NO_DISPONIBLE'},503);}
 };
}

