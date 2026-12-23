/* Panel exclusivamente administrativo. La autorización se verifica en cada API.
   Sin credenciales de servidor, emails automáticos ni datos precargados. */
'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const api='/aulas/subalterno/api';
  const token=()=>localStorage.getItem('aula2_access_token')||'';
  const node=(tag,text,klass)=>{const e=document.createElement(tag);e.textContent=text;if(klass)e.className=klass;return e;};
  const msg=(text,err=false)=>{$('estado').textContent=text;$('estado').className=err?'warn':'';};
  async function req(path,options={}){
    const t=token();
    if(!t)throw Object.assign(new Error('Inicia sesión con la cuenta administradora.'),{status:401});
    const r=await fetch(api+path,{...options,cache:'no-store',headers:{Authorization:'Bearer '+t,...(options.body?{'Content-Type':'application/json'}:{})}});
    if(!r.ok){const d=await r.json().catch(()=>({}));throw Object.assign(new Error(d.error?.message||'No se pudo completar la operación.'),{status:r.status});}
    return r;
  }
  let consultaMuestra=0;
  function ocultarEstadisticas(){
    ++consultaMuestra;
    $('muestra-estadisticas').hidden=true;$('muestra-cifras').hidden=true;
    for(const id of ['muestra-hoy','muestra-semana','muestra-total'])$(id).textContent='—';
  }
  async function cargarEstadisticas(){
    ocultarEstadisticas();const consulta=consultaMuestra;
    $('muestra-estadisticas').hidden=false;$('muestra-estado').textContent='Cargando estadísticas…';
    try{
      const r=await req('/admin/muestra-descargas');const d=await r.json();
      if(consulta!==consultaMuestra||$('panel').hidden)return;
      if(![d.hoy,d.ultimos7dias,d.total].every(n=>Number.isSafeInteger(n)&&n>=0))throw new Error('Estadísticas no disponibles.');
      $('muestra-hoy').textContent=d.hoy.toLocaleString('es-ES');
      $('muestra-semana').textContent=d.ultimos7dias.toLocaleString('es-ES');
      $('muestra-total').textContent=d.total.toLocaleString('es-ES');
      $('muestra-cifras').hidden=false;$('muestra-estado').textContent='Descargas, no personas únicas. Se actualiza al pulsar Actualizar.';
    }catch(e){
      if(consulta!==consultaMuestra)return;
      if(e.status===401||e.status===403){ocultarEstadisticas();return;}
      $('muestra-estado').textContent='Estadísticas no disponibles. Puedes seguir revisando solicitudes.';
    }
  }
  let consultaAmazon=0;
  function ocultarAmazon(){
    ++consultaAmazon;
    $('amazon-estadisticas').hidden=true;$('amazon-cifras').hidden=true;
    for(const id of ['amazon-hoy','amazon-semana','amazon-total'])$(id).textContent='—';
  }
  async function cargarAmazon(){
    ocultarAmazon();const consulta=consultaAmazon;
    $('amazon-estadisticas').hidden=false;$('amazon-estado').textContent='Cargando estadísticas…';
    try{
      const r=await req('/admin/muestra-clics-amazon');const d=await r.json();
      if(consulta!==consultaAmazon||$('panel').hidden)return;
      if(![d.hoy,d.ultimos7dias,d.total].every(n=>Number.isSafeInteger(n)&&n>=0))throw new Error('Estadísticas no disponibles.');
      $('amazon-hoy').textContent=d.hoy.toLocaleString('es-ES');
      $('amazon-semana').textContent=d.ultimos7dias.toLocaleString('es-ES');
      $('amazon-total').textContent=d.total.toLocaleString('es-ES');
      $('amazon-cifras').hidden=false;$('amazon-estado').textContent='Clics, no personas únicas ni ventas. Se actualiza al pulsar Actualizar.';
    }catch(e){
      if(consulta!==consultaAmazon)return;
      if(e.status===401||e.status===403){ocultarAmazon();return;}
      $('amazon-estado').textContent='Estadísticas no disponibles. Puedes seguir revisando solicitudes.';
    }
  }
  function closePanel(error){ocultarEstadisticas();ocultarAmazon();$('panel').hidden=true;$('solicitudes').replaceChildren();$('login').hidden=false;msg(error.message,true);}
  async function revisar(s,action,nota,button){
    const texto=action==='autorizar'?'¿Confirmas que has revisado el justificante y autorizas esta solicitud?':s.estado==='AUTORIZADA'?'¿Confirmas la revocación del acceso de este comprador?':'¿Confirmas que rechazas esta solicitud?';
    if(!window.confirm(texto))return;
    button.disabled=true;
    try{await req('/admin/solicitudes/'+encodeURIComponent(s.id)+'/'+action,{method:'POST',body:JSON.stringify({nota})});await cargar();}
    catch(e){if(e.status===401||e.status===403)closePanel(e);else msg(e.message,true);}
    finally{button.disabled=false;}
  }
  async function descargar(s,b){
    b.disabled=true;
    try{
      const res=await req('/admin/justificante/'+encodeURIComponent(s.id));
      const blob=await res.blob(),url=URL.createObjectURL(blob);
      const ext=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','application/pdf':'pdf'})[blob.type];
      if(!ext){URL.revokeObjectURL(url);throw new Error('El servidor no pudo comprobar el formato.');}
      const a=document.createElement('a');a.href=url;a.download='justificante.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
    }catch(e){if(e.status===401||e.status===403)closePanel(e);else msg(e.message,true);return false;}finally{b.disabled=false;}
  }
  function mostrar(rows){
    const list=$('solicitudes');list.replaceChildren();
    if(!rows.length){list.append(node('p','No hay solicitudes para este estado.'));return;}
    rows.forEach(s=>{
      const c=node('article','');c.append(node('h2',s.estado||'Solicitud'));
      c.append(node('p','Correo de solicitud: '+(s.email||'—')));
      c.append(node('p','Pedido: '+(s.pedido_amazon||'—')));
      c.append(node('p','Recibida: '+(s.creado_en||'—'),'small'));
      const label=node('label','Nota de revisión (opcional)');const nota=document.createElement('textarea');nota.rows=2;nota.maxLength=500;label.append(nota);c.append(label);
      const actions=node('div','','actions');
      const proof=node('button','Descargar justificante','secondary');proof.type='button';proof.disabled=!s.justificante_ruta;
      let reviewed=false;
      const approve=node('button','Autorizar');approve.type='button';approve.disabled=true;
      proof.addEventListener('click',async()=>{reviewed=await descargar(s,proof); /* API verifies actual stored bytes again on approval. */ approve.disabled=!(reviewed&&s.justificante_ruta&&s.estado!=='AUTORIZADA');});
      approve.addEventListener('click',()=>{if(reviewed)revisar(s,'autorizar',nota.value,approve);});
      const reject=node('button',s.estado==='AUTORIZADA'?'Revocar acceso':'Rechazar','danger');reject.type='button';reject.disabled=s.estado==='RECHAZADA';
      reject.addEventListener('click',()=>revisar(s,'rechazar',nota.value,reject));
      actions.append(proof,approve,reject);c.append(actions);list.append(c);
    });
  }
  async function cargar(){
    try{
      await req('/admin/resumen');const r=await req('/admin/solicitudes?estado='+encodeURIComponent($('filtro').value));
      const d=await r.json();mostrar(Array.isArray(d.solicitudes)?d.solicitudes:[]);
      $('login').hidden=true;$('panel').hidden=false;msg('Solicitudes actualizadas.');cargarEstadisticas();cargarAmazon();
    }catch(e){closePanel(e);}
  }
  $('actualizar').addEventListener('click',cargar);$('filtro').addEventListener('change',cargar);
  $('cerrar').addEventListener('click',async()=>{try{await req('/auth/logout',{method:'POST'});}catch(_){}localStorage.removeItem('aula2_access_token');location.href='./';});
  cargar();
})();
