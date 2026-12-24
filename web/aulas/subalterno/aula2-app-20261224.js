/* Acceso instalable y ayuda en móviles. Sin service worker ni memoria caché de contenido.
   La URL de inicio, verificación Supabase, autorización y progreso siguen siendo los originales. */
'use strict';
(function(root){
  const AULA='/aulas/subalterno/';
  const PROD='https://oporadar-cadiz.pages.dev';
  const AUTH='https://jtyjdrrxmuppulbekfai.supabase.co';
  const TOKEN='aula2_access_token';
  const types=new Set(['magiclink','signup']);
  function parseLoginLink(raw,origin=PROD){
    // Solo enlaces de un uso emitidos para esta aula. Nunca aceptar JWT pegados,
    // enlaces de otras plataformas, redirecciones ajenas ni URL con credenciales.
    if(typeof raw!=='string'||raw.length>3000||origin!==PROD)return null;
    let u;try{u=new URL(raw.trim());}catch{return null;}
    if(u.protocol!=='https:'||u.username||u.password||u.hash)return null;
    const one=k=>u.searchParams.getAll(k).length===1?u.searchParams.get(k):'';
    const type=one('type');
    if(!types.has(type))return null;
    const valid=v=>typeof v==='string'&&/^[A-Za-z0-9._~=\-]{16,512}$/.test(v);
    if(u.origin===AUTH&&u.pathname==='/auth/v1/verify'){
      const token=one('token'),redirect=one('redirect_to');
      if(!valid(token)||redirect!==origin+AULA||u.searchParams.has('token_hash')||u.searchParams.has('access_token'))return null;
      return {token,type,redirect_to:origin+AULA};
    }
    if(u.origin===origin&&u.pathname===AULA&&valid(one('token_hash'))&&!u.searchParams.has('token')&&!u.searchParams.has('access_token')&&!u.searchParams.has('redirect_to')){
      return {token_hash:one('token_hash'),type};
    }
    return null;
  }
  async function redeemLink(payload, deps){
    // No navegar al enlace copiado. Canje de un único uso a través de la API
    // existente, que aplica los límites recién publicados y verifica con Supabase.
    const res=await deps.fetch(AULA+'api/auth/verify-link',{method:'POST',
      headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(payload)});
    const d=await res.json().catch(()=>({}));
    if(!res.ok||d.ok!==true||typeof d.access_token!=='string'||!d.access_token){
      throw Error(d?.error?.message||'No se ha podido abrir este enlace. Solicita uno nuevo si ya lo pulsaste.');
    }
    deps.storage.setItem(TOKEN,d.access_token);
    // El panel original verificará usuario y autorización con /sesion al abrirse.
    deps.reload();
  }
  const api={parseLoginLink,redeemLink};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(!root||!root.document)return;
  const doc=root.document;
  let installEvent=null;
  let installed=false;
  const el=id=>doc.getElementById(id);
  const standalone=()=>Boolean(root.navigator.standalone)||root.matchMedia('(display-mode: standalone)').matches||root.matchMedia('(display-mode: minimal-ui)').matches;
  const preview=()=>root.location.origin!==PROD;
  function refresh(){
    const banner=el('a2-app-install'),fallback=el('a2-app-login-help');
    if(!banner||!fallback)return;
    const running=standalone()||installed;
    banner.hidden=running;
    fallback.hidden=!standalone()||preview()||doc.documentElement.dataset.a2UiState==='autorizado';
    const btn=el('a2-install-button');
    if(preview()){
      btn.textContent='Ver cómo se instala';
      el('a2-app-note').textContent='Vista previa. Instala el aula cuando esté publicada en la web principal.';
    }else if(installEvent){btn.textContent='Instalar aula';}
    else btn.textContent='Añadir al móvil';
  }
  root.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    // Una vista previa nunca ofrece una instalación real.
    if(!preview())installEvent=event;
    refresh();
  });
  root.addEventListener('appinstalled',()=>{installed=true;installEvent=null;refresh();});
  function init(){
    const panel=el('a2-app-install');if(!panel)return;
    const btn=el('a2-install-button'),details=el('a2-install-details'),link=el('a2-paste-link'),submit=el('a2-redeem-link'),msg=el('a2-paste-message');
    btn.addEventListener('click',async()=>{
      if(preview()||!installEvent){details.open=!details.open;btn.setAttribute('aria-expanded',String(details.open));return;}
      const e=installEvent;installEvent=null;btn.disabled=true;
      try{await e.prompt();const choice=await e.userChoice;if(choice.outcome==='accepted'){el('a2-app-note').textContent='Instalación solicitada. Busca el icono Aula 2 Radar en tu pantalla.';}else{details.open=true;}}catch{details.open=true;}finally{btn.disabled=false;refresh();}
    });
    details.addEventListener('toggle',()=>btn.setAttribute('aria-expanded',String(details.open)));
    submit.addEventListener('click',async()=>{
      if(preview()||!standalone())return;
      const data=parseLoginLink(link.value,root.location.origin);link.value='';
      if(!data){msg.textContent='Pega un enlace de acceso nuevo enviado por OpoRadarCádiz. No pegues tu contraseña.';return;}
      msg.textContent='Comprobando enlace…';submit.disabled=true;
      try{await redeemLink(data,{fetch:root.fetch.bind(root),storage:root.localStorage,reload:()=>root.location.replace(AULA)});}
      catch(e){msg.textContent=e.message||'No se ha podido abrir el enlace. Solicita uno nuevo.';}
      finally{submit.disabled=false;}
    });
    const display=root.matchMedia('(display-mode: standalone)');
    display.addEventListener?.('change',refresh);
    new MutationObserver(refresh).observe(doc.documentElement,{attributes:true,attributeFilter:['data-a2-ui-state']});
    refresh();
  }
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(typeof window==='undefined'?null:window);
