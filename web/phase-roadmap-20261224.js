'use strict';
(function(root){
  const validDate=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;};
  const https=s=>{try{return new URL(s).protocol==='https:';}catch{return false;}};
  const str=s=>String(s||'');
  const norm=s=>str(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const iso=(d,m,y)=>{const s=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');return validDate(s)?s:'';};
  const todayISO=()=>{const parts=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(x=>parts.find(p=>p.type===x).value).join('-');};
  const fmt=s=>validDate(s)?s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4):'';
  const date=e=>e.officialPublishedOn||e.publishedOn||e.date||'';
  const type=e=>norm(e.type||e.tipo_evento).replace(/[\s-]+/g,'_');
  const title=e=>str(e.title||e.text||e.titulo_evento);
  const eventOk=(e,today)=>e&&e.approved===true&&e.publicado===true&&!e.retirado_en&&!e.retiredAt&&(!e.publicationStatus||['approved','aprobado','publicada','published','validada'].includes(norm(e.publicationStatus)))&&validDate(date(e))&&date(e)<=today&&https(e.url);
  const list=(...x)=>new Set(x);
  const types={
    provisional:list('lists','lista_provisional','listas_provisionales','admission_lists'),
    definitive:list('lists_final','lista_definitiva','listas_definitivas','lists_definitive','final_lists'),
    examdate:list('exam','fecha_examen','examen','exam_scheduled','exam_date'),
    examheld:list('examen_realizado','exam_held'),
    key:list('key','plantilla','examen_plantilla','plantilla_provisional'),
    keyfinal:list('plantilla_definitiva','definitive_key'),
    claims:list('impugnaciones','reclamaciones_plantilla','impugnacion_plantilla'),
    results:list('results','resultados','publicacion_resultados'),
    merit:list('meritos','valoracion_meritos','baremacion','baremo'),
    final:list('resolucion_final','finished','finalizado','propuesta_nombramiento','relacion_definitiva','seleccion_definitiva'),
    docs:list('presentacion_documentacion','documentacion'),
    appointment:list('nombramiento','contratacion','contrato'),
    join:list('toma_posesion','incorporacion'),
    pool:list('constitucion_bolsa','bolsa_definitiva','lista_bolsa','bolsa_constituida'),
    calls:list('llamamiento','llamamientos'),
    opening:list('apertura_plazo'),
    oep:list('oferta_empleo_publico','oep')
  };
  function parseExam(e){
    if(validDate(e.eventOn))return e.eventOn;
    const m=title(e).match(/\b(?:examen|ejercicios?)\s*(?:el|:)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/i);
    return m?iso(m[1],m[2],m[3]):'';
  }
  function parseCorrection(e){
    if(validDate(e.subsanationEndOn))return e.subsanationEndOn;
    const m=title(e).match(/(?:subsanaci[oó]n(?:\s+de\s+exclusiones)?|correcci[oó]n\s+de\s+exclusiones)\s*(?:del?\s+|:\s*)\d{1,2}(?:\/\d{1,2}\/\d{4})?\s+al\s+(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/i);
    return m?iso(m[1],m[2],m[3]):'';
  }
  function build(r,state,today=todayISO()){
    const raw=[...(Array.isArray(r.events)?r.events:[]),...(Array.isArray(r.announcements)?r.announcements:[]),...Object.entries(r.milestones||{}).map(([k,e])=>({...e,type:e?.type||k}))];
    const events=raw.filter(e=>eventOk(e,today)).sort((a,b)=>date(b).localeCompare(date(a)));
    const find=k=>events.find(e=>types[k].has(type(e)));
    const ev=(e,label='Publicado')=>e?{status:'done',note:label+' · '+fmt(date(e)),url:e.url}:null;
    const s=(id,label,v)=>({id,label,status:'pending',note:'Pendiente',...(v||{})});
    const p=norm(r.processType),sys=norm(r.selectionSystem||r.sistema_acceso);
    const pool=p==='pool'||r.opportunityType==='temporary_roster'||/\bbolsa\b/.test(p);
    const combined=['combined','concurso_oposicion','concurso-oposicion'].includes(p)||/concurso[- ]oposicion/.test(sys);
    const noKnowledgeExam=r.knowledgeExamRequired===false;
    const assessedMerits=r.meritAssessment===true;
    const pureMerit=!combined&&(p==='merit'||p==='concurso'||/^(merit|concurso de meritos|concurso puro)\b/.test(sys)||(noKnowledgeExam&&assessedMerits));
    const knownExam=!noKnowledgeExam&&!pureMerit&&(combined||p==='opposition'||p==='oposicion'||/\boposicion\b/.test(sys));
    const examEvent=find('examdate'),examOn=examEvent?parseExam(examEvent):'';
    const examHeld=find('examheld')||find('key')||find('keyfinal');
    const prov=find('provisional'),def=find('definitive');
    const correction=events.find(e=>(types.provisional.has(type(e))||type(e)==='subsanacion')&&parseCorrection(e));
    const correctionEnd=correction?parseCorrection(correction):'';
    const base=validDate(r.publishedOn)&&r.publishedOn<=today&&https(r.url);
    const end=r.applicationsEndOn,start=r.applicationsStartOn;
    const source=[r.deadlineSourceUrl,r.applicationStatusSourceUrl,r.applicationSourceUrl,r.boeUrl,r.url].find(https);
    const permanent=root?.OpoData?.isPermanentApplication(r,today)===true;
    const open=state==='open'&&(permanent||(validDate(end)&&end>=today&&(!validDate(start)||start<=today)));
    const closed=state!=='cancelled'&&(state==='closed'||['closed','cerrada','cerrado'].includes(norm(r.applicationStatus))||(validDate(end)&&end<today&&state!=='review')||['lists','lists_final','exam','key','results','finished'].includes(state));
    const stages=[
      s('oep','Oferta de empleo',ev(find('oep'))||(base&&/\bOEP\b|oferta de empleo p[uú]blico/i.test(str(r.offer))?{status:'done',note:'OEP identificada · '+str(r.offer),url:r.url}:null)),
      s('bases','Bases y convocatoria',base?{status:'done',note:'Publicadas · '+fmt(r.publishedOn),url:r.url}:null),
      s('applications','Inscripción',closed?{status:'done',note:validDate(end)&&end<today?'Cerrada · '+fmt(end):'Plazo cerrado',url:source}:open?{status:'current',note:permanent?'Inscripción permanente · sin fecha de cierre publicada':'Abierta hasta '+fmt(end),url:source}:validDate(start)&&start>today&&source?{status:'pending',note:'Apertura · '+fmt(start),url:source}:(find('opening')?{status:'current',note:'Apertura anunciada · confirmar fechas',url:find('opening').url}:null)),
      s('provisional','Lista provisional',ev(prov)),
      s('correction','Subsanaciones',correction&&(correctionEnd<today||def&&date(def)>=date(correction))?{status:'done',note:'Plazo terminado · '+fmt(correctionEnd),url:correction.url}:correction&&correctionEnd>=today?{status:'current',note:'Hasta '+fmt(correctionEnd)+' · ya inscritos',url:correction.url}:null),
      s('definitive','Lista definitiva',ev(def))
    ];
    // A scheduled date does not prove that the exercise took place.
    if(!pureMerit&&!noKnowledgeExam){
      stages.push(s('examdate','Fecha de examen',examEvent?{status:'done',note:examOn?'Anunciada · '+fmt(examOn):'Fecha anunciada · consultar',url:examEvent.url}:null),
        s('examheld','Realización de pruebas',examHeld?ev(examHeld,'Prueba realizada'):examOn?{status:'pending',note:examOn<today?'Fecha pasada · sin confirmar':'Prevista · '+fmt(examOn),url:examEvent.url}:null),
        s('key','Plantilla de respuestas',ev(find('key'),'Plantilla publicada')||(!knownExam?{status:'unknown',note:'Si hay prueba tipo test'}:null)),
        s('claims','Impugnación de preguntas',(find('claims')?{status:'unknown',note:'Trámite anunciado · consultar plazo',url:find('claims').url}:null)||(!knownExam?{status:'unknown',note:'Según las bases'}:null)),
        s('keyfinal','Plantilla definitiva',ev(find('keyfinal'),'Publicada')||(!knownExam?{status:'unknown',note:'Si hay prueba tipo test'}:null)));
    }else if(!pool){
      stages.push(s('examdate','Fecha de examen',{status:'na',note:'No aplica: concurso de méritos'}),s('examheld','Realización de pruebas',{status:'na',note:'No aplica'}),s('key','Plantilla de respuestas',{status:'na',note:'No aplica'}),s('claims','Impugnación de preguntas',{status:'na',note:'No aplica'}),s('keyfinal','Plantilla definitiva',{status:'na',note:'No aplica'}));
    }
    stages.push(s('results','Resultados',ev(find('results'))),
      s('merit','Valoración de méritos',ev(find('merit'))||(knownExam&&!combined?{status:'na',note:'No aplica en oposición pura'}:!combined&&!pureMerit?{status:'unknown',note:'Según las bases'}:null)));
    if(pool){stages.push(s('pool','Constitución de bolsa',ev(find('pool'))),s('calls','Llamamientos',ev(find('calls'),'Llamamiento publicado')));}
    else stages.push(s('final','Relación final y propuesta',ev(find('final'))),s('docs','Entrega de documentación',(find('docs')?{status:'unknown',note:'Trámite anunciado · consultar plazo',url:find('docs').url}:null)),s('appointment','Nombramiento o contrato',ev(find('appointment'),'Anuncio oficial')),s('join','Toma de posesión / incorporación',ev(find('join'),'Anuncio oficial')));
    // A later official milestone does not prove that individual missing steps occurred.
    const lastDone=stages.reduce((last,x,i)=>x.status==='done'&&x.id!=='examdate'?i:last,-1);
    for(let i=0;i<lastDone;i++)if(stages[i].status==='pending'||stages[i].status==='current'){stages[i].status='unknown';stages[i].note='Sin constancia en el radar';}
    const explicit=stages.find(x=>x.status==='current');
    const halted=state==='cancelled';
    if(halted){for(const x of stages)if(x.status==='current'){x.status='pending';x.note='Proceso detenido';}}
    else if(!explicit&&state!=='finished'){
      const next=stages.find((x,i)=>i>lastDone&&x.status==='pending');
      if(next){next.status='current';next.note=next.note==='Pendiente'?'Siguiente prevista · sin fecha confirmada':next.note;}
    }
    return {stages,halted,pool,pureMerit};
  }
  function render(r,state,el,official){
    const data=build(r,state);
    const block=el('section','detail-block phase-roadmap');block.setAttribute('aria-label','Seguimiento del proceso');
    block.append(el('h2','','¿En qué fase está la convocatoria?'));
    const legend=el('div','phase-roadmap-legend');
    for(const [status,label] of [['done','Superada / publicada'],['current','Actual o siguiente'],['pending','Pendiente'],['unknown','Sin constancia / no aplica']]){
      const item=el('span','phase-legend-item');item.dataset.status=status;item.append(el('i','phase-dot'),el('span','',label));legend.append(item);
    }
    block.append(legend);
    if(data.halted)block.append(el('p','phase-alert','Proceso suspendido o anulado. No se indicará una fase siguiente hasta nueva publicación oficial.'));
    const list=el('ol','phase-roadmap-grid');for(const x of data.stages){
      const item=el('li','phase-step');item.dataset.status=x.status;
      if(x.status==='current')item.setAttribute('aria-current','step');
      const marker=el('span','phase-dot');marker.setAttribute('aria-hidden','true');
      const copy=el('div','phase-copy');copy.append(el('strong','',x.label),el('small','',x.note));
      if(x.url&&https(x.url)){const a=official('Fuente',x.url);a.setAttribute('aria-label','Fuente oficial de '+x.label);copy.append(a);}
      item.append(marker,copy);list.append(item);
    }block.append(list,el('p','phase-footnote','Las fases se adaptan al tipo de proceso. Los anuncios y fechas se muestran según información registrada; una fecha futura no significa que la prueba se haya celebrado.'));
    if(data.pool)block.append(el('p','phase-footnote','Estar en una bolsa no garantiza un contrato: los llamamientos dependen de las necesidades.'));
    return block;
  }
  const api={build,render,parseCorrection,parseExam};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.OpoPhase=api;
})(typeof window==='undefined'?null:window);

