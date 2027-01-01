(() => {
'use strict';
const root=document.getElementById('rd-home');if(!root)return;
const URL_API='./api/aula/ruta-diaria';
const stateAttr=()=>document.documentElement.dataset.a2UiState;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let generation=0,controller=null,plan=null,busy=false;
const fmt=s=>s?.split('-').reverse().join('/');
const days=['D','L','M','X','J','V','S'];
const weekday=s=>new Date(s+'T12:00:00Z').getUTCDay();
const active=()=>stateAttr()==='autorizado';
function discard(){generation++;controller?.abort();controller=null;plan=null;busy=false;root.hidden=true;root.replaceChildren();}
function fail(message){
  if(!active())return discard();
  root.hidden=false;root.innerHTML='<div class="rd-head"><h2>Mi estudio de hoy</h2></div><div class="rd-body"><p role="status">'+esc(message)+'</p><p class="rd-muted">Las siete modalidades de práctica siguen disponibles.</p><button class="rd-primary" data-retry>Reintentar</button></div>';
  root.querySelector('[data-retry]').onclick=load;
}
async function request(body,show){if(!active()||busy)return;busy=true;const g=++generation;controller?.abort();controller=new AbortController();
 try{
  const opts={cache:'no-store',credentials:'same-origin',signal:controller.signal,headers:{Accept:'application/json'}};
  if(body){opts.method='POST';opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}
  const r=await fetch(URL_API,opts),data=await r.json();if(g!==generation||!active())return;
  if(r.status===401||r.status===403){discard();return;}
  if(!r.ok||data.ok!==true||!data.plan)throw Object.assign(new Error('No se pudo verificar tu ruta.'),{status:r.status});
  plan=data.plan;render();if(show)show(data);
 }catch(e){if(g===generation&&active()&&e.name!=='AbortError')fail(e.status===409?'Tu plan cambió. Actualízalo para continuar.':'No se pudo verificar tu ruta. No se contabiliza ningún avance.');}
 finally{if(g===generation)busy=false;}
}
function load(){if(!active())return discard();controller?.abort();busy=false;root.hidden=false;root.innerHTML='<div class="rd-head"><h2>Mi estudio de hoy</h2></div><div class="rd-body"><p role="status">Comprobando tu progreso…</p></div>';void request();}
function panel(html){const p=root.querySelector('[data-panel]');p.hidden=false;p.innerHTML=html;p.scrollIntoView({block:'nearest'});return p;}
function lesson(){
 if(!plan||!plan.ficha)return;
 const f=plan.ficha;
 const href='te-explicamos/?tema='+Number(plan.theme)+'&id='+encodeURIComponent(f.id);
 const p=panel('<h3>'+esc(f.title)+'</h3><p class="rd-muted">'+esc(f.themeName)+'</p><p><a class="rd-button rd-primary" href="'+href+'">Leer ficha completa →</a></p>'+(f.prompt?'<form class="rd-form"><label>Comprueba tu comprensión: <strong>'+esc(f.prompt)+'</strong><textarea name="answer" rows="4" maxlength="1000" required placeholder="Escribe tu respuesta con tus palabras"></textarea></label><p class="rd-muted">No se califica automáticamente ni se guarda lo que escribas. Podrás compararlo con la respuesta desarrollada.</p><p role="alert" data-warning></p><button class="rd-primary">Contrastar mi respuesta</button></form>':'<p class="rd-muted">Esta ficha no dispone de una comprobación verificable en la ruta. Leerla no se registra como una tarea completada.</p>'));
 const form=p.querySelector('form');if(!form)return;form.onsubmit=e=>{e.preventDefault();const answer=form.answer.value.trim();if(answer.length<3){p.querySelector('[data-warning]').textContent='Escribe tu respuesta para poder compararla.';return;}form.querySelector('button').disabled=true;void request({action:'ficha',ficha:f.id,answer},data=>{const panelResult=panel('<div class="rd-feedback"><strong>Respuesta desarrollada · autoevaluación sin nota</strong><p>'+esc(data.model)+'</p><p class="rd-muted">Tu respuesta se ha entregado y el modelo se ha mostrado. Esto no significa que la respuesta sea correcta.</p></div><button class="rd-primary" data-continue>Volver a mi plan</button>');panelResult.querySelector('[data-continue]').onclick=render;});};
}
function edit(){const p=panel('<h3>Ajusta tu tiempo</h3><form class="rd-form"><label>Minutos al día <select name="minutes">'+[10,20,30,45,60].map(v=>'<option '+(plan.prefs.minutes===v?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+(plan.exam?'':'<label>Horizonte personal <select name="horizon">'+[4,6,8,12].map(v=>'<option value="'+v+'" '+(plan.prefs.horizon_weeks===v?'selected':'')+'>'+v+' semanas</option>').join('')+'</select><span class="rd-muted">No es la fecha del examen. Se actualizará cuando exista fecha oficial.</span></label>')+'<span>Tus días de estudio</span><div class="rd-days">'+[1,2,3,4,5,6,0].map(d=>'<label><input type="checkbox" name="days" value="'+d+'" '+(plan.prefs.weekdays.includes(d)?'checked':'')+'>'+days[d]+'</label>').join('')+'</div><p data-warning role="alert"></p><button class="rd-primary">Guardar plan</button></form>');
 p.querySelector('form').onsubmit=e=>{e.preventDefault();const checked=[...p.querySelectorAll('[name=days]:checked')].map(e=>Number(e.value));if(!checked.length){p.querySelector('[data-warning]').textContent='Elige al menos un día.';return;}p.querySelector('button').disabled=true;void request({action:'preferences',minutes:Number(p.querySelector('[name=minutes]').value),weekdays:checked,horizon_weeks:Number(p.querySelector('[name=horizon]')?.value||plan.prefs.horizon_weeks),version:plan.prefs.version});};
}
function calendar(){const p=panel('<h3>Tu calendario</h3><p class="rd-muted">Próximos 7 días · '+plan.available+' jornadas disponibles.</p><div class="rd-week">'+plan.week.map(x=>'<div class="rd-day" data-status="'+esc(x.status)+'"><strong>'+days[weekday(x.day)]+'</strong>'+esc(x.day.slice(8))+'<br>'+({completado:'Hecho',pendiente:'Estudio',descanso:'Libre'})[x.status]+'</div>').join('')+'</div><p>Jornadas con ficha y test verificados: '+plan.studiedDays+'.</p><p>Jornadas pendientes: '+plan.missed.length+'.</p><p class="rd-muted">Recuperar distribuye tiempo adicional, no marca días estudiados.</p>'+(plan.missed.length&&plan.available?'<button class="rd-primary" data-recover>Redistribuir días perdidos</button>':''));
 const b=p.querySelector('[data-recover]');if(b)b.onclick=()=>{b.disabled=true;void request({action:'recover'},()=>panel('<h3>Plan reorganizado</h3><p>El estudio pendiente añade '+plan.extra+' minutos estimados por jornada. Los días perdidos no se marcan estudiados.</p>'+(plan.estimatedExtra>15?'<p>La carga excede 15 minutos diarios; prioriza los contenidos y ajusta tu horizonte o disponibilidad.</p>':'')));};
}
function render(){
 if(!active()||!plan)return discard();root.hidden=false;
 const p=plan,done=[p.fichaContrastada,p.testDone,p.reviewDone||p.reviewNotNeeded],n=done.filter(Boolean).length;
 const deadline=p.exam?p.remaining+' días para el examen · '+fmt(p.exam):'Fecha de examen pendiente · horizonte '+p.prefs.horizon_weeks+' semanas';
 const mins=p.phase.reduce((a,b)=>a+b,0);
 const tasks=[['Ficha esencial',p.phase[0]+' min · '+(p.ficha?.title||'Ficha no disponible'), p.ficha?'<button data-lesson class="rd-primary">'+(p.fichaContrastada?'Revisar':'Empezar')+' →</button>':'<a class="rd-button" href="te-explicamos/?tema='+Number(p.theme)+'">Ver fichas →</a>'],
 ['Mini-test',p.phase[1]+' min · Tema '+Number(p.theme)+' (10 preguntas sugeridas)', '<a class="rd-button" href="tests-por-temas/?ruta=diaria&tema='+Number(p.theme)+'">Abrir →</a>'],
 ['Repaso de errores',p.phase[2]+' min · '+(p.reviewNotNeeded?'Sin errores pendientes':p.pending+' por repasar'),'<a class="rd-button" href="mis-errores/">Abrir →</a>']];
 root.innerHTML='<div class="rd-head"><p class="rd-kicker">'+esc(p.label)+' · Ruta diaria</p><h2>Mi estudio de hoy</h2><p class="rd-count">'+esc(deadline)+'</p></div><div class="rd-body"><div class="rd-summary"><span>'+mins+' min · '+p.prefs.weekdays.length+' días/semana</span><span>'+n+'/3 pasos'+(p.reviewNotNeeded?' (repaso libre)':'')+'</span></div><div class="rd-bar" role="progressbar" aria-label="Pasos completos o sin repaso pendiente" aria-valuenow="'+n+'" aria-valuemax="3"><span style="width:'+n/3*100+'%"></span></div><p class="rd-muted">'+p.available+' jornadas hasta '+(p.exam?'el examen':'tu horizonte')+' · Progreso verificado de tu cuenta.</p><p class="rd-topic"><strong>Tema de hoy:</strong> '+esc(p.themeName)+'</p>'+
 (!p.studyAllowed?'<div class="rd-note">'+(p.remaining?'Hoy tienes descanso; puedes estudiar si lo deseas.':p.exam?'La fecha prevista ha llegado o ya pasó. Consulta la convocatoria.':'Tu horizonte ha terminado. Ajusta tu planificación.')+'</div>':'')+
 (p.missed.length?'<div class="rd-note">Tienes '+p.missed.length+' jornada(s) pendiente(s). <button data-calendar>Reorganizar</button></div>':'')+
 (p.extra?'<p class="rd-note">+'+p.extra+' min estimados por recuperación'+(p.estimatedExtra>15?' (carga limitada; revisa tu disponibilidad)':'')+'.</p>':'')+
 '<div>'+tasks.map((t,i)=>'<div class="rd-task"><span class="rd-num">'+(done[i]?'✓':i+1)+'</span><div><h3>'+esc(t[0])+'</h3><p>'+esc(t[1])+'</p>'+(i===0?'<a class="rd-muted" href="te-explicamos/?tema='+Number(p.theme)+'">Tema '+Number(p.theme)+' de '+p.topics+' · Ver fichas</a>':'')+'</div>'+t[2]+'</div>').join('')+'</div><p class="rd-muted">El test cuenta al finalizar el tema indicado. El repaso cuenta al terminar una sesión real. Ficha: autoevaluación sin nota, no se marca por abrirla.</p><div class="rd-actions"><button data-edit>Ajustar tiempo</button><button data-calendar>Calendario y progreso</button><button data-refresh>Actualizar</button></div><div class="rd-panel" data-panel hidden></div></div>';
 root.querySelector('[data-edit]').onclick=edit;const lessonButton=root.querySelector('[data-lesson]');if(lessonButton)lessonButton.onclick=lesson;root.querySelector('[data-refresh]').onclick=load;root.querySelectorAll('[data-calendar]').forEach(b=>b.onclick=calendar);
}
function sync(){if(active()&&!plan&&!busy)load();else if(!active())discard();}
new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['data-a2-ui-state']});
window.addEventListener('pageshow',()=>{if(active())load()});window.addEventListener('focus',()=>{if(active()&&!busy&&!root.querySelector('[data-panel]:not([hidden])'))load()});
sync();
})();
