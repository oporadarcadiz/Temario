'use strict';
(()=>{
  const labels={all:'Todos',opposition:'Oposición',combined:'Concurso-oposición',merit:'Concurso de méritos',pool:'Bolsa de trabajo'};
  const stateLabels=window.OpoData.STATE_LABELS;
  const stateLabel=state=>window.OpoData.stateLabel(state);
  const results=document.getElementById('opportunity-results'),summary=document.getElementById('opportunity-summary');
  const revision=document.getElementById('opportunity-revision'),savedFilter=document.getElementById('saved-filter'),savedCount=document.getElementById('saved-count');
  const storageKey='oporadar:radar:saved:v1';
  const requestedPhase=window.location?.hash?.slice(1);
  const pageStep=8;
  let pageSize=pageStep,opportunities=[],phase=Object.hasOwn(labels,requestedPhase)?requestedPhase:'all',ready=false,onlySaved=false,archiveView=false,quickMode='all';
  const archiveControls=[...document.querySelectorAll('[data-archive]')];
  const quickControls=[...document.querySelectorAll('[data-quick]')],quickNote=document.getElementById('quick-note');
  const fields={search:document.getElementById('radar-search'),place:document.getElementById('radar-place'),level:document.getElementById('radar-level'),deadline:document.getElementById('radar-deadline'),municipality:document.getElementById('radar-municipality'),category:document.getElementById('radar-category'),status:document.getElementById('radar-status'),sort:document.getElementById('radar-sort')};
  if(['open','soon'].includes(requestedPhase)&&fields.deadline){quickMode=requestedPhase;fields.deadline.value=requestedPhase;}
  const radarFields=document.querySelector('.radar-fields');
  const legacyFavoriteNote=[...document.querySelectorAll('.opportunity-local-note')].find(note=>note.textContent.includes('Los favoritos estarán disponibles próximamente'));
  if(legacyFavoriteNote)legacyFavoriteNote.textContent='Pulsa el corazón de una ficha para seguirla. Inicia sesión para guardar tus convocatorias; los avisos por correo se activarán al conectar el servicio de suscripciones.';
  if(radarFields){
    radarFields.hidden=true;radarFields.id='radar-advanced';
    const note=document.getElementById('radar-qualification-note');if(note)note.hidden=true;
    const controls=document.createElement('div');controls.className='radar-disclosure';
    const button=document.createElement('button');button.type='button';button.className='radar-disclosure-button';
    button.textContent='⌕  Buscar y filtrar';button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','radar-advanced');
    button.addEventListener('click',()=>{const open=radarFields.hidden;radarFields.hidden=!open;if(note)note.hidden=!open;button.setAttribute('aria-expanded',String(open));button.textContent=open?'−  Ocultar filtros':'⌕  Buscar y filtrar';if(open)fields.search?.focus();});
    controls.append(button);radarFields.before(controls);
  }
  const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function matches(record){if(quickMode==='tracking'&&!isTracking(record))return false;const text=fold(fields.search?.value),place=fields.place?.value,level=fields.level?.value,deadline=fields.deadline?.value;if(text&&!fold(record.organism+' '+record.title+' '+record.location+' '+(record.requirements||'')).includes(text))return false;if(place&&record.location!==place)return false;if(fields.municipality?.value&&record.location!==fields.municipality.value)return false;if(fields.category?.value&&record.qualificationFilter!==fields.category.value)return false;if(fields.status?.value&&effectiveState(record)!==fields.status.value)return false;if(level&&record.qualificationFilter!==level)return false;if(deadline&&deadline!=='all'){if(!isOpen(record))return false;if(deadline==='soon'&&!isSoon(record))return false;}return true;}
  const expanded=new Set();let saved=new Set();
  try { const ids=JSON.parse(localStorage.getItem(storageKey));if(Array.isArray(ids))saved=new Set(ids.filter(id=>typeof id==='string')); }catch{}
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  // Una fecha de fin vencida nunca se muestra como plazo abierto. El proceso
  // permanece en seguimiento hasta que exista un cierre oficial verificable.
  // Se muestra la anulación solo cuando el cierre coincide con un evento
  // de incidencia aprobado y publicado para esta misma convocatoria.
  const verifiedCancellation=record=>window.OpoData.verifiedCancellation(record);
  function effectiveState(record,date=today()){
    // Un único motor de estados para listado y ficha: prevalece la novedad
    // oficial más avanzada, sin crear una ficha nueva ni duplicar el ID.
    return window.OpoData.deriveState(record,date);
  }
  function validISO(value){return /^\d{4}-\d{2}-\d{2}$/.test(value||'')&&!Number.isNaN(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;}
  function isOpen(record,date=today()){return effectiveState(record,date)==='open'&&(window.OpoData.isPermanentApplication(record,date)||(validISO(record.applicationsEndOn)&&record.applicationsEndOn>=date))&&(!record.applicationsStartOn||(validISO(record.applicationsStartOn)&&record.applicationsStartOn<=date))&&!isArchived(record,date);}
  function daysLeft(record,date=today()){return validISO(record.applicationsEndOn)?(Date.parse(record.applicationsEndOn)-Date.parse(date))/86400000:NaN;}
  function isSoon(record,date=today()){return isOpen(record,date)&&daysLeft(record,date)<=7;}
  function isTracking(record){return ['closed','lists','lists_final','exam','key','results','finished'].includes(effectiveState(record));}
  function groupRank(record){return isSoon(record)?0:isOpen(record)?1:isTracking(record)?2:3;}
  function activeQuick(){if(archiveView)return '';if(quickMode==='tracking')return 'tracking';if(fields.deadline?.value==='open')return 'open';if(fields.deadline?.value==='soon')return 'soon';return !fields.status?.value?'all':'';}

  // Excluir ofertas privadas ordinarias. También se admiten programas públicos
  // remunerados aunque los gestione una entidad colaboradora.
  function isEligibleOpportunity(record){
    const publicBody=/\b(ayuntamiento|diputaci[oó]n|junta de andaluc[ií]a|universidad|consorcio|mancomunidad|agencia p[uú]blica|entidad local|empresa p[uú]blica|empresa municipal|grupo energ[eé]tico|servicio andaluz de salud|administraci[oó]n p[uú]blica)\b/i;
    // Ministerios y organismos estatales también pueden convocar plazas del ámbito validado.
    const stateBody=/^(ministerio\b|administraci[oó]n de justicia\b|autoridad portuaria\b|agencia estatal\b|organismo aut[oó]nomo\b)/i;
    if(publicBody.test(record.organism||'')||stateBody.test(String(record.organism||'').trim()))return true;
    const kind=String(record.opportunityType||record.tipo_oportunidad||'').toLowerCase();
    const sponsor=record.publicSponsor||record.organismo_financiador||record.organismo_publico||'';
    return ['public_program','programa_publico'].includes(kind)&&record.remunerated===true&&publicBody.test(sponsor);
  }
  function isTemporaryRoster(record){return record.opportunityType==='temporary_roster'&&record.processType==='merit'&&record.places==null&&Number.isSafeInteger(record.rosterCapacity)&&record.rosterCapacity>0;}
  function addDays(date,days){const value=new Date(date+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);}
  function archiveInfo(record,date=today()){
    const c=record.closure;
    // La anulación es una noticia importante: mantenerla visible dos semanas
    // antes de moverla a la pestaña Archivadas, sin eliminar el historial.
    const cancellation=verifiedCancellation(record);
    if(cancellation)return addDays(cancellation.publishedOn,14)<=date?cancellation:null;
    if(c&&c.reason==='cancelled')return null;
    if(c&&c.approved===true&&c.publicado===true&&['completed','expired','replaced'].includes(c.reason)&&c.text?.trim()&&safeUrl(c.url)&&/^\d{4}-\d{2}-\d{2}$/.test(c.publishedOn)&&/^\d{4}-\d{2}-\d{2}$/.test(c.verifiedOn)&&c.publishedOn<=c.verifiedOn&&c.verifiedOn<=record.reviewedOn&&c.verifiedOn<=date)return c;
    const final=(record.events||[]).filter(e=>e?.type==='resolucion_final'&&e.approved===true&&e.publicado===true&&!e.retirado_en&&/^\d{4}-\d{2}-\d{2}$/.test(e.officialPublishedOn||'')&&safeUrl(e.url)).sort((a,b)=>b.officialPublishedOn.localeCompare(a.officialPublishedOn))[0];
    return final&&addDays(final.officialPublishedOn,14)<=date?{publishedOn:final.officialPublishedOn,verifiedOn:final.officialPublishedOn,text:'Resultado definitivo publicado. Visible durante dos semanas antes de archivo.',url:final.url}:null;
  }
  function isArchived(record,date=today()){return !!archiveInfo(record,date);}
  function selectedRecords(){return opportunities.filter(o=>isArchived(o)===archiveView);}
  function dateLabel(iso){return new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Madrid'}).format(new Date(iso+'T12:00:00Z'));}
  function reviewAge(record,date=today()){return Math.floor((Date.parse(date+'T12:00:00Z')-Date.parse(record.reviewedOn+'T12:00:00Z'))/86400000);}
  function countFor(key){const records=selectedRecords().filter(o=>matches(o)&&(!onlySaved||saved.has(o.id)));return key==='all'?records.length:records.filter(o=>o.processType===key).length;}
  function addText(tag,className,value){const el=document.createElement(tag);el.className=className;el.textContent=value;return el;}
  function safeUrl(url){try{return new URL(url).protocol==='https:';}catch{return false;}}
  function officialLink(title,url){const a=document.createElement('a');a.textContent=title;a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
  function followNotice(record,mode='login'){
    let dialog=document.getElementById('follow-notice');
    if(!dialog){dialog=document.createElement('dialog');dialog.id='follow-notice';dialog.className='follow-notice';dialog.innerHTML='<form method="dialog"><button class="follow-close" aria-label="Cerrar">×</button><p class="eyebrow">SEGUIMIENTO PERSONAL</p><h2 data-follow-title></h2><p data-follow-copy></p><a class="button gold" data-follow-action href="/cuenta.html"></a><p class="follow-note" data-follow-note></p></form>';document.body.append(dialog);}
    const followed=mode==='follow',unfollowed=mode==='unfollow',localOnly=mode==='local';
    dialog.querySelector('[data-follow-title]').textContent=followed?'Te has inscrito correctamente.':unfollowed?'Has dejado de seguir esta convocatoria.':localOnly?'Guardado en este navegador.':'Recibe las novedades oficiales.';
    dialog.querySelector('[data-follow-copy]').textContent=followed?`La encontrarás en tu cuenta. Cuando actives los avisos por correo, te informaremos de novedades verificadas. No dejes de consultar manualmente el expediente oficial de “${record.title}”.`:unfollowed?'Ya no aparecerá entre tus convocatorias seguidas. Puedes volver a marcar el corazón cuando quieras.':localOnly?'No hemos podido sincronizarla ahora mismo. Reintenta la sincronización desde Mi cuenta.':`Inicia sesión y recibe un email cuando haya una novedad verificada sobre “${record.title}”.`;
    const action=dialog.querySelector('[data-follow-action]');action.textContent=followed||unfollowed||localOnly?'Entendido':'Inicia sesión o crea tu cuenta';action.href=followed||unfollowed||localOnly?'#':'/cuenta.html';action.onclick=followed||unfollowed||localOnly?event=>{event.preventDefault();dialog.close();}:null;
    dialog.querySelector('[data-follow-note]').textContent=followed?'Los envíos se activarán al conectar el servicio de correo y aceptar los avisos en tu cuenta.':unfollowed?'No presentaremos ninguna solicitud en tu nombre.':localOnly?'No se presentará ninguna solicitud en tu nombre.':'Podrás seguir esta convocatoria y elegir avisos por correo. Nunca presentaremos una solicitud en tu nombre.';
    if(typeof dialog.showModal==='function')dialog.showModal();else window.alert('Inicia sesión y recibe un email cuando haya novedades verificadas sobre esta oferta.');
  }
  async function save(){try{localStorage.setItem(storageKey,JSON.stringify([...saved]));await window.OpoAccount?.save?.();return true;}catch{return false;}}
  function trackStep(label,detail,status,url){const item=document.createElement('li');item.className='tracking-step tracking-'+status;item.append(addText('span','tracking-mark',status==='done'?'✓':'·'));const body=document.createElement('div');body.append(addText('strong','',label),addText('p','',detail));if(safeUrl(url))body.append(officialLink('Ver documento',url));item.append(body);return item;}
  function officialHistory(record){
    const events=[{date:record.publishedOn,title:'Convocatoria en el organismo',url:record.url,type:'published'},
      {date:record.boePublishedOn,title:'Publicación en '+(/^https:\/\/(?:www\.)?boe\.es\//i.test(record.boeUrl||'')?'BOE':record.officialBulletin||'boletín oficial'),url:record.boeUrl,type:'bulletin'},
      ...(record.announcements||[])];
    for(const item of Array.isArray(record.events)?record.events:[])if(item?.approved===true&&item.publicado===true&&item.officialPublishedOn&&item.title&&safeUrl(item.url))events.push({date:item.officialPublishedOn,title:item.title,url:item.url,id:item.id,type:item.type});
    const names={lists:'Lista provisional de admitidos y excluidos',lists_final:'Lista definitiva de admitidos y excluidos',exam:'Fecha del examen',key:'Plantilla de respuestas',results:'Resultados'};
    for(const [stage,item] of Object.entries(record.milestones||{}))if(item?.publishedOn&&safeUrl(item.url))events.push({date:item.publishedOn,title:names[stage]||item.text||stage,url:item.url,type:stage,text:item.text});
    const archived=archiveInfo(record);if(archived)events.push({date:archived.publishedOn,title:'Cierre verificado: '+archived.text,url:archived.url,type:'closure'});
    const unique=window.OpoData.dedupeHistory(events);
    const box=document.createElement('div');box.className='announcement-history';box.append(addText('h4','','Historial de anuncios oficiales'));
    const list=document.createElement('ol');list.className='announcement-list';
    unique.filter(item=>item.date&&item.title&&safeUrl(item.url)).sort((a,b)=>b.date.localeCompare(a.date)).forEach(item=>{const row=document.createElement('li');row.append(addText('time','',dateLabel(item.date)),addText('span','',item.title),officialLink('Documento',item.url));row.children[0].dateTime=item.date;list.append(row);});
    box.append(list);return box;
  }
  function trackingPanel(record,state){
    const panel=document.createElement('div');panel.className='tracking-panel';panel.id=`tracking-${record.id}`;panel.hidden=!expanded.has(record.id);
    const list=document.createElement('ol');list.className='tracking-list';
    list.append(trackStep('Bases y convocatoria',`Publicadas el ${dateLabel(record.publishedOn)}.`,'done',record.url));
    const applications=state==='open'?'Plazo abierto según la última revisión. '+record.period:state==='review'?'Fecha de revisión alcanzada. Comprueba en el organismo si el plazo sigue abierto.':state==='closed'?'El plazo de solicitudes ha finalizado según la fecha publicada. Seguimos pendientes de listas, examen o resultado oficial.':record.period;
    list.append(trackStep('Solicitudes',applications,state==='open'?'now':state==='review'?'review':'done',record.boeUrl));
    const stages=record.selectionSystem==='merit'?[['lists','Listas de admisión'],['results','Resultados del concurso de méritos']]:[['lists','Listas de admisión'],['exam','Fecha y lugar del examen'],['key','Plantilla de respuestas'],['results','Resultados']];
    for(const [key,label] of stages){const event=record.milestones?.[key];const verified=event&&typeof event.text==='string'&&event.text.trim()&&safeUrl(event.url);list.append(trackStep(label,verified?event.text:'Sin documento verificado en el radar. Consulta el expediente oficial.',verified?'done':'pending',verified?event.url:null));}
    panel.append(addText('p','eyebrow','SEGUIMIENTO DEL PROCESO'),list,officialHistory(record),addText('p','tracking-note','El estado procede de la última revisión indicada abajo. Si hay un anuncio nuevo, prevalece siempre la fuente oficial.'));
    const application=document.createElement('section');application.className='application-guide';application.append(addText('h4','','Cómo presentar la solicitud'),addText('p','tracking-note',record.applicationNote||'Consulta la presentación de solicitudes en las bases oficiales.'),addText('p','tracking-note','1. Comprueba titulación y requisitos. 2. Prepara la documentación y paga la tasa si corresponde. 3. Presenta la solicitud en el registro indicado. 4. Guarda el justificante de presentación.'),addText('p','tracking-note','Tasa: '+(record.fees||'Pendiente de comprobar en las bases; no se presume gratuita.')),officialLink(record.applicationUrl?'Abrir sede de solicitudes':'Consultar instrucciones oficiales',record.applicationUrl||record.url),...(record.applicationSourceUrl?[officialLink('Nota oficial sobre la solicitud',record.applicationSourceUrl)]:[]),addText('p','tracking-note','Crear una cuenta en OpoRadarCádiz no presenta tu solicitud al organismo.'));panel.append(application);
    const archived=archiveInfo(record);if(archived){panel.append(addText('p','tracking-note',`Archivada tras verificar el cierre el ${dateLabel(archived.verifiedOn)}: ${archived.text}`),officialLink('Documento de cierre',archived.url));}
    if(record.selectionSystem==='merit'){panel.append(addText('p','tracking-note','Selección por méritos, sin examen ni plantilla de respuestas.'));if(record.details)panel.append(addText('p','tracking-note',record.details));if(Array.isArray(record.categories)){const breakdown=document.createElement('ul');breakdown.className='announcement-list';for(const category of record.categories)breakdown.append(addText('li','',category.title+': '+category.places+' plazas'));panel.append(addText('h4','','Plazas por categoría'),breakdown);}if(safeUrl(record.applicationUrl))panel.append(officialLink('Sede de solicitudes',record.applicationUrl));}
    return panel;
  }
  function verifiedEvents(record){
    const events=[{date:record.publishedOn,title:'Convocatoria publicada',url:record.url,type:'published'},
      {date:record.boePublishedOn,title:'Publicación oficial',url:record.boeUrl,type:'bulletin'},
      ...(Array.isArray(record.announcements)?record.announcements:[]).filter(x=>x.date&&x.title&&safeUrl(x.url)&&x.approved===true&&x.publicado===true&&(!x.publicationStatus||['approved','published','publicada','validada'].includes(String(x.publicationStatus).toLowerCase())))];
    for(const [key,item] of Object.entries(record.milestones||{}))if(item?.publishedOn&&safeUrl(item.url)&&item.approved===true&&item.publicado===true&&(!item.publicationStatus||['approved','published','publicada','validada'].includes(String(item.publicationStatus).toLowerCase())))events.push({date:item.publishedOn,title:{lists:'Listas',lists_final:'Listas definitivas',exam:'Fecha de examen',key:'Plantilla',results:'Resultados'}[key]||item.text||key,url:item.url,type:key});
    for(const item of Array.isArray(record.events)?record.events:[])if(item?.approved===true&&item.publicado===true&&!item.retirado_en&&['approved','published'].includes(String(item.publicationStatus||item.estado_validacion||'').toLowerCase())&&item.officialPublishedOn&&item.title&&safeUrl(item.url))events.push({date:item.officialPublishedOn,title:item.title,url:item.url,id:item.id,type:item.type});
    const archived=archiveInfo(record);if(archived)events.push({date:archived.publishedOn,title:'Cierre documentado',url:archived.url,type:'closure'});
    return window.OpoData.dedupeHistory(events).filter(e=>/^\d{4}-\d{2}-\d{2}$/.test(e.date)).sort((a,b)=>b.date.localeCompare(a.date));
  }
  function lastChange(record){return verifiedEvents(record)[0]||{date:record.publishedOn,title:'Convocatoria publicada'};}
  function sorting(a,b){
    const mode=fields.sort?.value||'recommended';
    if(mode==='recommended'){const rank=groupRank(a)-groupRank(b);if(rank)return rank;if(isOpen(a)&&isOpen(b))return a.applicationsEndOn.localeCompare(b.applicationsEndOn)||a.id.localeCompare(b.id);}
    if(mode==='published')return b.publishedOn.localeCompare(a.publishedOn)||a.id.localeCompare(b.id);
    if(mode==='modified')return lastChange(b).date.localeCompare(lastChange(a).date)||a.id.localeCompare(b.id);
    if(mode==='deadline')return (a.applicationsEndOn||'9999-12-31').localeCompare(b.applicationsEndOn||'9999-12-31')||a.id.localeCompare(b.id);
    const x=lastChange(a),y=lastChange(b);
    return y.date.localeCompare(x.date)||a.id.localeCompare(b.id);
  }
  function renderRow(record){
    const detail='/convocatoria.html?id='+encodeURIComponent(record.id);
    const card=document.createElement('article');card.className='opportunity-row';card.id=record.id;
    const link=document.createElement('a');link.className='opportunity-card-link';link.href=detail;
    const head=addText('div','opportunity-card-head','');
    head.append(addText('h3','',record.title||'Puesto sin especificar'),addText('p','opportunity-card-organism',record.organism||'Organismo no indicado'));
    const reference=record.expediente_oficial||record.source_reference||record.expedienteOficial||record.sourceReference||record.reference||record.convocationNumber||record.id;
    const count=isTemporaryRoster(record)?'Listado de '+record.rosterCapacity+' aspirantes · contrataciones según necesidad':record.places==null?'Plazas sin determinar':record.places+' '+(Number(record.places)===1?'plaza':'plazas');
    const meta=addText('p','opportunity-card-reference','Ref. '+reference+' · '+count);
    let state=effectiveState(record);
    if(state==='open'&&!isOpen(record))state='review';
    const cancellation=verifiedCancellation(record);
    const archived=isArchived(record),soon=isSoon(record),open=isOpen(record);
    card.dataset.state=archived?'archived':state;
    card.dataset.urgency=soon?'soon':(!archived&&isTracking(record)?'tracking':'other');
    if(cancellation)card.classList.add('opportunity-row-cancelled');
    const status=addText('p','opportunity-card-status',cancellation?stateLabel('cancelled'):archived?'Archivada':soon?'Cierra pronto':open?(window.OpoData.isPermanentApplication(record)?'Inscripción permanente':'Inscripción abierta'):stateLabel(state));
    link.append(head,meta,status);
    if(open&&window.OpoData.isPermanentApplication(record)){link.append(addText('p','opportunity-card-date','Sin fecha de cierre publicada · consultar disponibilidad en el organismo'));}
    else if(open){const n=daysLeft(record);link.append(addText('p','opportunity-card-date','Hasta '+dateLabel(record.applicationsEndOn)+(n===0?' · Hoy':n===1?' · Mañana':soon?' · '+n+' días':'')));}
    else if(!archived&&isTracking(record)){const latest=lastChange(record);if(validISO(latest.date))link.append(addText('p','opportunity-card-date','Último anuncio: '+dateLabel(latest.date)));}
    const heart=document.createElement('button');heart.type='button';heart.className='opportunity-card-heart';heart.style.setProperty('pointer-events','auto','important');heart.style.zIndex='3';const followed=saved.has(record.id);heart.innerHTML='<svg class="opo-liquid-heart" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false"><path class="opo-liquid-fill" d="M16 28C11.6 24.1 3 18.5 3 11.6 3 4.5 11.7 2.8 16 9 20.3 2.8 29 4.5 29 11.6 29 18.5 20.4 24.1 16 28Z"/><path class="opo-liquid-line" d="M16 28C11.6 24.1 3 18.5 3 11.6 3 4.5 11.7 2.8 16 9 20.3 2.8 29 4.5 29 11.6 29 18.5 20.4 24.1 16 28Z"/></svg>';heart.classList.toggle('is-following',followed);heart.setAttribute('aria-pressed',String(followed));heart.setAttribute('aria-label',(followed?'Dejar de seguir ':'Seguir ')+record.title);heart.title=followed?'Dejar de seguir esta convocatoria':'Seguir esta convocatoria';heart.addEventListener('click',async event=>{event.preventDefault();event.stopPropagation();await window.OpoAccountReady;const account=window.OpoAccount?.get?.();if(!account){followNotice(record);return;}const wasFollowing=saved.has(record.id);if(wasFollowing)saved.delete(record.id);else saved.add(record.id);const persisted=await save();heart.dataset.touched='yes';heart.classList.toggle('is-following',!wasFollowing);heart.setAttribute('aria-pressed',String(!wasFollowing));heart.setAttribute('aria-label',(wasFollowing?'Seguir ':'Dejar de seguir ')+record.title);heart.title=wasFollowing?'Seguir esta convocatoria':'Dejar de seguir esta convocatoria';followNotice(record,persisted?(wasFollowing?'unfollow':'follow'):'local');});
    card.append(link,heart);
    if(cancellation){
      const warning=document.createElement('div');warning.className='opportunity-annulment';
      warning.append(addText('p','','El anuncio de bases ha quedado sin efectos. Se esperan nuevas bases; las plazas no se declaran suprimidas.'));
      warning.append(officialLink('Consultar anulación publicada en el BOP de Cádiz',cancellation.url));
      card.append(warning);
    }
    return card;
  }
  function newsletterCard(){
    const section=document.createElement('aside');section.className='weekly-newsletter';section.innerHTML='<div><p class="eyebrow">BOLETÍN GRATUITO</p><h2>Novedades de la semana, cada lunes.</h2><p>Elige en tu cuenta si quieres recibir un resumen de convocatorias y anuncios oficiales verificados.</p></div><div><a class="button gold" href="/cuenta.html#avisos">Configurar mis avisos</a><p class="weekly-note">Puedes cambiar o retirar tu consentimiento cuando quieras. Los envíos se activarán al conectar el servicio de correo.</p></div>';
    return section;
  }
  function render(){
    if(!ready)return;
    quickControls.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.quick===activeQuick())));
    if(quickNote)quickNote.textContent=activeQuick()==='open'?'Solo procesos con inscripción vigente según las fechas registradas. Consulta el documento oficial.':activeQuick()==='soon'?'Inscripciones que finalizan hoy o en los próximos siete días.':activeQuick()==='tracking'?'Plazos cerrados, listas, exámenes y resultados: no son nuevas inscripciones.':'Las inscripciones abiertas y las que cierran en 7 días se distinguen de los procesos ya iniciados.';
    archiveControls.forEach(button=>button.setAttribute('aria-pressed',String((button.dataset.archive==='archived')===archiveView)));
    document.querySelectorAll('[data-phase]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.phase===phase)));
    document.querySelectorAll('[data-count]').forEach(el=>el.textContent=countFor(el.dataset.count));
    savedFilter.setAttribute('aria-pressed',String(onlySaved));savedCount.textContent=selectedRecords().filter(o=>saved.has(o.id)).length;
    const visible=selectedRecords().filter(o=>(phase==='all'||o.processType===phase)&&(!onlySaved||saved.has(o.id))&&matches(o)).sort(sorting);
    summary.textContent=archiveView?(visible.length?`${visible.length} ${visible.length===1?'convocatoria archivada':'convocatorias archivadas'}`:'No hay convocatorias archivadas todavía'):`${visible.length} ${visible.length===1?'oportunidad':'oportunidades'}${activeQuick()==='open'?' con inscripción abierta':activeQuick()==='soon'?' que cierran pronto':activeQuick()==='tracking'?' en seguimiento':''}`;
    results.replaceChildren();
    const more=document.getElementById('opportunity-more');if(more)more.hidden=true;
    if(!visible.length){const empty=document.createElement('div');empty.className='opportunity-empty';const heading=activeQuick()==='open'?'No hay inscripciones abiertas que coincidan':activeQuick()==='soon'?'No hay plazos próximos a terminar que coincidan':onlySaved?'Aún no sigues procesos en esta selección':archiveView?'Aún no hay convocatorias archivadas':`Sin procesos verificados en «${labels[phase]}»`;const copy=['open','soon'].includes(activeQuick())?'Prueba otros filtros o selecciona «Todas» para ver procesos en otras fases.':onlySaved?'Pulsa «Seguir» en una convocatoria. Inicia sesión para conservarla en tu cuenta.':archiveView?'Aquí aparecerán dos semanas después de que se publique un resultado definitivo o cuando verifiquemos el cierre oficial. El fin del plazo de solicitudes no archiva una convocatoria.':'Consulta «Todos» para ver los procesos registrados. Se incorporarán nuevos procesos tras verificar sus documentos oficiales.';empty.append(addText('h3','',heading),addText('p','',copy));results.append(empty);return;}
    visible.slice(0,pageSize).forEach(record=>results.append(renderRow(record)));if(!archiveView&&!onlySaved&&activeQuick()==='all'&&phase==='all'&&!fields.search?.value&&!fields.place?.value&&!fields.level?.value&&!fields.municipality?.value&&!fields.category?.value&&!fields.status?.value)results.append(newsletterCard());if(more){more.hidden=visible.length<=pageSize;more.textContent='Cargar más convocatorias ('+Math.max(0,visible.length-pageSize)+' restantes)';}
  }
  document.querySelectorAll('[data-phase]').forEach(button=>button.addEventListener('click',()=>{if(!ready)return;phase=button.dataset.phase;pageSize=pageStep;render();if(button.classList.contains('stage-select'))document.getElementById('convocatorias').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});}));
  savedFilter.disabled=false;savedFilter.removeAttribute('aria-disabled');savedFilter.title='Ver mis convocatorias seguidas';savedFilter.setAttribute('aria-label','Ver mis convocatorias seguidas');savedFilter.firstChild.nodeValue='♡ Mis convocatorias ';
  savedFilter.addEventListener('click',async()=>{await window.OpoAccountReady;if(!window.OpoAccount?.get?.()){location.href='/cuenta.html';return;}onlySaved=!onlySaved;render();});
  quickControls.forEach(button=>button.addEventListener('click',()=>{if(!ready)return;quickMode=button.dataset.quick;archiveView=false;pageSize=pageStep;if(fields.deadline)fields.deadline.value=quickMode==='open'?'open':quickMode==='soon'?'soon':'all';if(fields.status)fields.status.value='';render();}));
  archiveControls.forEach(button=>button.addEventListener('click',()=>{archiveView=button.dataset.archive==='archived';quickMode='all';pageSize=pageStep;if(fields.deadline)fields.deadline.value='all';if(fields.status)fields.status.value='';render();}));
  Object.values(fields).filter(Boolean).forEach(el=>el.addEventListener('input',()=>{if(el===fields.deadline||el===fields.status)quickMode='all';pageSize=pageStep;render();}));document.getElementById('opportunity-more')?.addEventListener('click',()=>{pageSize+=pageStep;render();});
  async function load(){try{await window.OpoAccountReady;try{saved=new Set(JSON.parse(localStorage.getItem(storageKey)||'[]'));}catch{saved=new Set();}const data=await window.OpoData.loadOpportunities();const seen=new Set();opportunities=data.opportunities.filter(o=>{if(!o.id||seen.has(o.id)||o.published!==true||(o.publicationStatus!=null&&!['published','approved','publicada','validada','aprobado'].includes(String(o.publicationStatus).toLowerCase()))||o.approved===false||!isEligibleOpportunity(o)||!o.title||!(o.opportunityType==='temporary_roster'?isTemporaryRoster(o):(Number.isInteger(o.places)&&o.places>=1||o.processType==='pool'&&o.places==null))||!/^\d{4}-\d{2}-\d{2}$/.test(o.publishedOn)||!/^\d{4}-\d{2}-\d{2}$/.test(o.boePublishedOn)||!/^\d{4}-\d{2}-\d{2}$/.test(o.reviewedOn))return false;try{if(new URL(o.url).protocol!=='https:'||new URL(o.boeUrl).protocol!=='https:')return false;}catch{return false;}seen.add(o.id);return true;});if(opportunities.some(o=>o.id===requestedPhase)){onlySaved=false;archiveView=isArchived(opportunities.find(o=>o.id===requestedPhase));}ready=true;
    const towns=[...new Set(opportunities.map(o=>o.location).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));const municipal=fields.municipality;if(municipal)for(const town of towns){const option=document.createElement('option');option.value=town;option.textContent=town;municipal.append(option);}
    revision.textContent=`Selección publicada (última revisión de la base: ${dateLabel(data.reviewedOn)}). Las fechas de consulta no se consideran novedades.${data.notice?' '+data.notice:''}`;render();if(opportunities.some(o=>o.id===requestedPhase))document.getElementById(requestedPhase)?.scrollIntoView({block:'start'});}catch{summary.textContent='No se han podido cargar las convocatorias.';results.replaceChildren(addText('p','opportunity-empty','Recarga la página para volver a intentarlo.'));}}
  load();
})();

