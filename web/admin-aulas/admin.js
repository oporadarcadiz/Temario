import {CLASSES,count,summary,route,tokens} from './model.mjs';
const $=id=>document.getElementById(id);
let session='',counts={},altas={},selected=null,version=0,authEpoch=0,installEvent=null,refreshEpoch=null,loggingOut=false;
function e(tag,text,cls){const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node}
function stat(m){$('status').textContent=m}
function setBadge(n){try{if(n===null||n===0){navigator.clearAppBadge?.().catch(()=>{})}else{navigator.setAppBadge?.(n).catch(()=>{})}}catch(_){}}
function clearPrivate(){clearTemarios();clearMuestras();version++;authEpoch++;session='';counts={};altas={};selected=null;setBadge(null);$('list').replaceChildren();$('stats').hidden=true;$('stats').replaceChildren();$('detail').hidden=true;$('dashboard').hidden=false;$('total').textContent='—';$('total-altas').textContent='—';$('summary-note').textContent='Inicia sesión para ver los avisos';$('login').hidden=false;$('logout').hidden=true;$('refresh').disabled=true;draw()}
async function request(a,path,{method='GET',body,token=session}={}){
 if(!token)throw Object.assign(Error('Inicia sesión.'),{status:401});
 const options={method,cache:'no-store',credentials:'same-origin',redirect:'error',headers:{Authorization:'Bearer '+token}};
 if(body!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
 const r=await fetch(route(a,path),options);
 if(!r.ok){const d=await r.json().catch(()=>({}));throw Object.assign(Error(d.error?.message||'No se pudo completar la operación.'),{status:r.status})}
 return r;
}
$("install").addEventListener('click',async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$('install').hidden=true}});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installEvent=event;$('install').hidden=false});
window.addEventListener('appinstalled',()=>$('install').hidden=true);
function altaValida(x){
 return x&&['registradas','activas','prorrogadas','proximas7','sin_acceso'].every(k=>count(x[k])!==null)&&
 x.registradas===x.activas+x.prorrogadas+x.sin_acceso&&x.proximas7<=x.activas ? x : null;
}
function fecha(x){const t=Date.parse(x);return Number.isFinite(t)?new Intl.DateTimeFormat('es-ES',{dateStyle:'short',timeZone:'Europe/Madrid'}).format(t):'—'}
function draw(){
 const grid=$('grid');grid.replaceChildren();
 for(const a of CLASSES){
  const n=count(counts[a.id]);const b=e('button','', 'card');b.type='button';b.style.setProperty('--accent',a.color);b.dataset.active=String(Boolean(a.api&&session&&n!==null));b.disabled=!(a.api&&session&&n!==null);
  b.append(e('div','','card-top'));const content=e('div','','card-body');const top=e('div','','card-kicker');
  top.append(e('span','AULA '+a.id));top.append(e('span',n===null?'—':String(n),'badge'+(n>0?' alert':n===0?' zero':'')));content.append(top,e('h3',a.title),e('p',a.subtitle),e('span',!a.api?'Sin solicitudes conectadas':n===null?'Pendientes no disponibles':n===0?'Sin pendientes · Ver lista':n+' pendientes · Ver lista','open'));if(a.api&&session){const x=altaValida(altas[a.id]);content.append(e('span',x?('Altas: '+x.registradas+' · Incluidas: '+x.activas):'Altas: —','trial-count'))}b.append(content);
  b.addEventListener('click',()=>open(a));grid.append(b);
 }
 const aa=CLASSES.filter(a=>a.api).map(a=>altaValida(altas[a.id]));$('total-altas').textContent=session&&aa.every(Boolean)?String(aa.reduce((n,x)=>n+x.registradas,0)):'—';const n=summary(counts);$('total').textContent=n===null?'—':String(n);if(session)$('summary-note').textContent=n===null?'Alguna aula no está disponible':'Aulas con solicitudes conectadas';setBadge(session?n:null);
}
async function authenticate(){
 if(loggingOut)return;clearPrivate();const check=authEpoch;stat('Comprobando permisos…');
 const attempts=tokens(localStorage);const first=CLASSES.find(a=>a.id===2);
 for(const token of attempts)try{
   const r=await request(first,'/admin/resumen',{token});const d=await r.json();
   if(check!==authEpoch||loggingOut)return;if(count(d.pendientes)===null||!d.admin?.id)continue;
   session=token;counts[2]=d.pendientes;$('login').hidden=true;$('logout').hidden=false;$('refresh').disabled=false;
   await refresh();return
 }catch(_){}
 if(check===authEpoch){stat('Inicia sesión con una cuenta administradora.');draw();}
}
function clearTemarios(){
 const sect=$('temario-peticiones');if(!sect)return;sect.hidden=true;$('temario-total').textContent='—';$('temario-list').replaceChildren();const d=sect.querySelector('details');if(d)d.open=false;
}
async function loadTemarios(token,epoch){
 const cfg=window.OPO_SUPABASE||{};if(!cfg.anonKey||!/^https:\/\/jtyjdrrxmuppulbekfai\.supabase\.co\/?$/.test(cfg.url||''))return;
 try{
  const res=await fetch(cfg.url.replace(/\/$/,'')+'/rest/v1/rpc/oporadar_bandeja_temarios',{method:'POST',headers:{apikey:cfg.anonKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:'{}',credentials:'omit'});
  if(token!==session||epoch!==authEpoch||loggingOut)return;
  if(!res.ok){clearTemarios();return;}
  const data=await res.json();if(token!==session||epoch!==authEpoch||loggingOut)return;
  if(!Number.isSafeInteger(data.total)||data.total<0||!Array.isArray(data.solicitudes)){clearTemarios();return;}
  const list=$('temario-list');list.replaceChildren();$('temario-total').textContent='('+data.total+')';
  if(!data.solicitudes.length)list.append(e('p','Todavía no hay peticiones.','muted'));
  for(const item of data.solicitudes.slice(0,100)){
   const row=e('article','','request');row.append(e('strong',String(item.oposicion||'')),e('p',String(item.organismo||'')),e('p',fecha(item.recibido),'muted'));
   if(item.enlace)row.append(e('p',String(item.enlace),'muted'));list.append(row);
  }
  $('temario-peticiones').hidden=false;
 }catch{if(token===session&&epoch===authEpoch)clearTemarios();}
}
function clearMuestras(){
 const sec=$('muestras-contador'); if(!sec)return;sec.hidden=true;$('muestras-contador-list').replaceChildren();
}
async function loadMuestras(token,epoch){
 const first=CLASSES.find(a=>a.id===2);
 try{
  const res=await request(first,'/admin/muestras-coleccion',{token}),data=await res.json();
  if(token!==session||epoch!==authEpoch||loggingOut)return;
  const labels={'subalterno':'Subalterno','aux-c2':'Auxiliar Diputación C2','tag-a1':'TAG A1','sas-c2':'Auxiliar SAS C2'};
  if(!data.libros||Object.keys(labels).some(k=>!data.libros[k]||!['hoy','ultimos7dias','total'].every(field=>Number.isSafeInteger(data.libros[k][field])&&data.libros[k][field]>=0)))throw Error('Datos no disponibles');
  const list=$('muestras-contador-list');list.replaceChildren();
  for(const [key,label] of Object.entries(labels)){
   const v=data.libros[key],row=e('p','');
   row.append(e('strong',label+': '+v.total+' total'),document.createTextNode(' · Hoy '+v.hoy+' · 7 días '+v.ultimos7dias));list.append(row);
  }
  $('muestras-contador').hidden=false;
 }catch{if(token===session&&epoch===authEpoch&&!loggingOut)clearMuestras();}
}
async function refresh(){
 if(!session||refreshEpoch===authEpoch)return;const epoch=authEpoch;refreshEpoch=epoch;stat('Actualizando solicitudes…');
 const capture=session;try{
 const entries=await Promise.all(CLASSES.filter(a=>a.api).map(async a=>{try{const r=await request(a,'/admin/resumen');const d=await r.json();return[a.id,count(d.pendientes),null,altaValida(d.altas)]}catch(err){return[a.id,null,err.status,null]}}));
 if(capture!==session||epoch!==authEpoch)return;
 if(entries.some(([id,,status])=>id===2&&(status===401||status===403))){clearPrivate();stat('Tu sesión ha caducado o no tiene permisos.');return}
 for(const [id,n,,a] of entries){counts[id]=n;altas[id]=a;}if(selected&&count(counts[selected.id])===null){version++;selected=null;$('list').replaceChildren();$('stats').replaceChildren();$('stats').hidden=true;$('detail').hidden=true;$('dashboard').hidden=false;}draw();void loadTemarios(capture,epoch);void loadMuestras(capture,epoch);stat(summary(counts)===null?'No se han podido consultar todos los contadores.':'Última comprobación: '+new Date().toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}))
 }finally{if(refreshEpoch===epoch)refreshEpoch=null}
}
function open(a){
 if(!session||!a.api||count(counts[a.id])===null)return;
 selected=a;version++;$('dashboard').hidden=true;$('detail').hidden=false;$('detail-title').textContent='Aula '+a.id+' · '+a.title;$('filter').value='PENDIENTE';loadList()
}
function back(){version++;selected=null;$('list').replaceChildren();$('stats').replaceChildren();$('stats').hidden=true;$('detail').hidden=true;$('dashboard').hidden=false;refresh()}
async function loadStats(a,v){
 const specs=a.id===2?[['/admin/muestra-descargas','Descargas de la muestra'],['/admin/muestra-clics-amazon','Clics de Amazon desde la web']]:[];
 const all=await Promise.all(specs.map(async ([path,title])=>{try{const r=await request(a,path);const d=await r.json();if(![d.hoy,d.ultimos7dias,d.total].every(n=>count(n)!==null))return null;return {title,...d}}catch(_){return null}}))
 if(v!==version||a!==selected||!session)return;
 const stats=$('stats');stats.replaceChildren();let visible=1;const aStats=altaValida(altas[a.id]);stats.append(e('h3','Altas y periodo incluido'));
 if(aStats){stats.append(e('p','Registradas: '+aStats.registradas+' · Incluidas: '+aStats.activas+' · Prorrogadas: '+aStats.prorrogadas),e('p','Próximos 7 días: '+aStats.proximas7+' · Sin acceso activo: '+aStats.sin_acceso),e('p','Última alta: '+fecha(aStats.ultimo_alta)+' · Próximo fin: '+fecha(aStats.proximo_vencimiento)))}else stats.append(e('p','Contabilidad no disponible. Inténtalo de nuevo.'));
 stats.append(e('p','Renovación de pago: todavía no habilitada.','muted'));
 let publicStats=0;for(const x of all){if(!x)continue;visible++;publicStats++;stats.append(e('h3',x.title),e('p','Hoy: '+x.hoy+' · 7 días: '+x.ultimos7dias+' · Total: '+x.total))}
 if(publicStats)stats.append(e('p','Son interacciones, no ventas ni personas únicas.','muted'));if(visible)stats.hidden=false;
}
async function loadList(){
 if(!selected||!session)return;
 const a=selected,v=++version;$('list').replaceChildren(e('p','Cargando solicitudes…'));$('stats').replaceChildren();$('stats').hidden=true;loadStats(a,v);
 try{
 const r=await request(a,'/admin/solicitudes?estado='+encodeURIComponent($('filter').value));const d=await r.json();
 if(v!==version||a!==selected||!session)return;$('list').replaceChildren();
 const rows=Array.isArray(d.solicitudes)?d.solicitudes:[];if(!rows.length){$('list').append(e('p','No hay solicitudes en este estado.'));return}
 for(const s of rows){if(typeof s.id!=='string'||!(/^[A-Za-z0-9_-]+$/.test(s.id)))continue;const node=e('article','','request');node.append(e('h3',s.estado||'Solicitud'));if(a.id===5){node.append(e('p','Edición: '+(s.formato==='KINDLE'?'Kindle · 30 días':'Papel · 60 días')),e('p','Referencia de solicitud: '+s.id.slice(0,8)),e('p','Recibida: '+fecha(s.creado_en)))}else node.append(e('p','Correo: '+(s.email||'—')),e('p','Pedido: '+(s.pedido_amazon||'—')),e('p','Recibida: '+(s.creado_en||'—')));
 if(s.trial&&fecha(s.trial.activation_at)!=='—'&&fecha(s.trial.trial_end)!=='—')node.append(e('p','Alta: '+fecha(s.trial.activation_at)+' · Fin '+(a.id===5&&s.formato==='KINDLE'?'30':'60')+' días: '+fecha(s.trial.trial_end),'trial-detail'));
 const label=e('label','Nota de revisión (opcional)');const nota=document.createElement('textarea');nota.maxLength=500;nota.rows=2;label.append(nota);if(a.id!==5)node.append(label);
 const actions=e('div','','actions'),proof=e('button','Descargar justificante','secondary'),approve=e('button','Autorizar'),reject=e('button',s.estado==='AUTORIZADA'?'Revocar acceso':'Rechazar','danger');
 proof.disabled=!s.justificante_ruta;approve.disabled=true;reject.disabled=s.estado==='RECHAZADA';
 let reviewed=false;
 proof.addEventListener('click',async()=>{proof.disabled=true;try{
 const r=await request(a,'/admin/justificante/'+encodeURIComponent(s.id));const b=await r.blob();const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','application/pdf':'pdf'}[b.type];if(!ext)throw Error('Formato no verificado.');
 if(v!==version||a!==selected)return;const u=URL.createObjectURL(b);const link=document.createElement('a');link.href=u;link.download='justificante.'+ext;link.click();setTimeout(()=>URL.revokeObjectURL(u),1000);reviewed=true;approve.disabled=s.estado==='AUTORIZADA';
 }catch(err){if(err.status===401||err.status===403){clearPrivate()}stat(err.message)}finally{proof.disabled=false}});
 async function decide(action){
 if(v!==version||a!==selected||!session||action==='autorizar'&&!reviewed)return;
 const prompt=action==='autorizar'?'¿Has revisado el justificante y autorizas este comprador de Aula '+a.id+'?':s.estado==='AUTORIZADA'?'¿Revocar únicamente el acceso de Aula '+a.id+'?':'¿Rechazar la solicitud de Aula '+a.id+'?';
 if(!window.confirm(prompt))return;approve.disabled=reject.disabled=proof.disabled=true;
 try{await request(a,'/admin/solicitudes/'+encodeURIComponent(s.id)+'/'+action,{method:'POST',body:a.id===5?{confirmado:action==='autorizar'}:{nota:nota.value}});await refresh();await loadList()}
 catch(err){if(err.status===401||err.status===403)clearPrivate();else if(v===version){stat(err.message);proof.disabled=!s.justificante_ruta;approve.disabled=!reviewed||s.estado==='AUTORIZADA';reject.disabled=s.estado==='RECHAZADA'}}
 }
 approve.onclick=()=>decide('autorizar');reject.onclick=()=>decide('rechazar');actions.append(proof,approve,reject);node.append(actions);$('list').append(node)}
 }catch(err){if(v!==version)return;if(err.status===401||err.status===403){clearPrivate();stat('Sesión no autorizada.')}else $('list').replaceChildren(e('p','No se ha podido cargar la lista. Inténtalo otra vez.'))}
}
$('check-session').addEventListener('click',authenticate);$('refresh').addEventListener('click',async()=>{await refresh();if(selected)await loadList()});$('back').addEventListener('click',back);$('filter').addEventListener('change',loadList);
$('logout').addEventListener('click',async()=>{if(!window.confirm('¿Cerrar sesión en la administración y en las aulas de este dispositivo?'))return;loggingOut=true;const old=tokens(localStorage);clearPrivate();for(const t of old)try{await fetch('/aulas/tag/api/auth/logout',{method:'POST',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+t}})}catch(_){}try{localStorage.removeItem('aula2_access_token');localStorage.removeItem('aula3_access_token');localStorage.setItem('aula3_signed_out','1');localStorage.removeItem('aula4_access_token');localStorage.setItem('aula4_signed_out','1');sessionStorage.removeItem('oporadar_sas_c2_access_token_v1');localStorage.setItem('oporadar_sas_c2_logout',String(Date.now()))}catch(_){}loggingOut=false;stat('Sesión cerrada.');});
window.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&session)refresh()});
window.addEventListener('storage',event=>{if(['aula2_access_token','aula3_access_token','aula4_access_token'].includes(event.key)){clearPrivate();authenticate()}});
setInterval(()=>{if(document.visibilityState==='visible'&&session)refresh()},30000);
authenticate();

