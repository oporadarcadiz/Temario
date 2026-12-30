// Nueva muestra pública del Subalterno. Conserva el contador histórico;
// ninguna nueva métrica, identificador de navegador o dato personal.
const ASSET = '/muestras/muestra-subalterno.pdf';
const PDF_NAME = 'OpoRadarCadiz_Muestra_LibroTest_Subalterno.pdf';
const textHeaders = {'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'};
export async function onRequest({request, env}) {
  if (request.method !== 'POST') return new Response('Descarga la muestra desde Temario.', {status:405,headers:{...textHeaders,Allow:'POST'}});
  const requestUrl = new URL(request.url);
  const origin=request.headers.get('Origin');
  const site=request.headers.get('Sec-Fetch-Site');
  if ((origin && origin !== requestUrl.origin) || (site && site !== 'same-origin')) {
    return new Response('Solicitud no permitida.',{status:403,headers:textHeaders});
  }
  // Ruta fija, sin entrada controlada por el visitante y sin transmitir sus cabeceras.
  const assetUrl = new URL(ASSET, requestUrl.origin);
  let bytes;
  try {
    const asset = await env.ASSETS.fetch(new Request(assetUrl, {method:'GET',credentials:'omit'}));
    if (!asset.ok || !asset.headers.get('Content-Type')?.toLowerCase().startsWith('application/pdf')) throw new Error('muestra no disponible');
    bytes = new Uint8Array(await asset.arrayBuffer());
    if (bytes.length < 5 || String.fromCharCode(...bytes.slice(0,5)) !== '%PDF-') throw new Error('muestra no válida');
  } catch {
    // Si la vinculación de Assets falla, el recurso estático sigue accesible.
    return new Response(null,{status:303,headers:{Location:assetUrl.pathname,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  const url=env.SUPABASE_URL?.replace(/\/+$/,'');
  const key=env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    try {
      const response=await fetch(url+'/rest/v1/rpc/registrar_descarga_muestra_libro', {
        method:'POST', headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:'{}', signal:AbortSignal.timeout(2500)
      });
      if (!response.ok) console.warn('[muestra] contador no disponible:',response.status);
    } catch { console.warn('[muestra] contador no disponible'); }
  }
  return new Response(bytes,{headers:{
    'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+PDF_NAME+'"',
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex',
    'Content-Length':String(bytes.byteLength)
  }});
}
