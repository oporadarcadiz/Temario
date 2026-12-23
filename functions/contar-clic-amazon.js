// Public anonymous counter. It does not navigate, collect user information or write cookies.
const h={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
export async function onRequest({request,env}){
 if(request.method!=='POST')return new Response(null,{status:405,headers:{...h,Allow:'POST'}});
 if(request.headers.get('Origin')!==new URL(request.url).origin || (request.headers.get('Sec-Fetch-Site')&&request.headers.get('Sec-Fetch-Site')!=='same-origin'))
   return new Response(null,{status:403,headers:h});
 const url=env.SUPABASE_URL?.replace(/\/+$/,'');const key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return new Response(null,{status:503,headers:h});
 try{
   const r=await fetch(url+'/rest/v1/rpc/registrar_clic_amazon_libro_test',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(2500)});
   return new Response(null,{status:r.ok?204:503,headers:h});
 }catch{return new Response(null,{status:503,headers:h});}
}
