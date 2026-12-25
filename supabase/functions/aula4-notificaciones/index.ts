// Endpoint privado por secreto independiente; no acepta destinos ni solicitudes de usuarios.
import { makeHandler } from './handler.mjs';
const url=Deno.env.get('SUPABASE_URL');
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const secret=Deno.env.get('AULA4_NOTIFICACIONES_WORKER_SECRET');
Deno.serve(makeHandler({secret,rpc:async (name:string,params:object)=>{
 if(!url||!key)throw Error('CONFIG');
 const response=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(params)});
 if(!response.ok)throw Error('RPC');
 return response.json();
}}));

