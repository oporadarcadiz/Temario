'use strict';
(function(root){
  const TYPES={inscripcion:'Fin de inscripción',subsanacion:'Fin de subsanación',examen:'Examen'};
  const EXAM_TYPES=new Set(['exam','fecha_examen','examen','exam_scheduled','exam_date']);
  const LIST_TYPES=new Set(['lists','lista_provisional','listas_provisionales','admission_lists','subsanacion']);
  const FINAL_LIST_TYPES=new Set(['lists_final','lista_definitiva','listas_definitivas','lists_definitive','final_lists']);
  const validDate=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;};
  const https=s=>{try{return new URL(s).protocol==='https:';}catch{return false;}};
  const madridDate=(date=new Date())=>{const parts=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const get=t=>parts.find(p=>p.type===t).value;return get('year')+'-'+get('month')+'-'+get('day');};
  const toISO=(day,month,year)=>{const s=year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0');return validDate(s)?s:'';};
  const type=e=>String(e.type||e.tipo_evento||'').toLowerCase();
  const published=e=>e.officialPublishedOn||e.publishedOn||'';
  const approved=e=>e&&e.approved===true&&e.publicado===true&&!e.retirado_en&&!e.retiredAt&&(!e.publicationStatus||['approved','aprobado','publicada','published','validada'].includes(String(e.publicationStatus).toLowerCase()))&&validDate(published(e))&&https(e.url);
  const title=e=>String(e.title||e.text||'');
  function parseExam(e){
    if(validDate(e.eventOn))return e.eventOn;
    // Publication dates and dates in summaries are NOT exam dates.
    const m=title(e).match(/\b(?:examen|ejercicios?)\s*(?:el|:)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/i);
    return m?toISO(m[1],m[2],m[3]):'';
  }
  function parseCorrection(e){
    if(validDate(e.subsanationEndOn))return e.subsanationEndOn;
    // Only explicit correction ranges in an approved event title. Never calculate working days.
    const m=title(e).match(/(?:subsanaci[oó]n(?:\s+de\s+exclusiones)?|correcci[oó]n\s+de\s+exclusiones)\s*(?:del?\s+|:\s*)\d{1,2}(?:\/\d{1,2}\/\d{4})?\s+al\s+(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/i);
    return m?toISO(m[1],m[2],m[3]):'';
  }
  function eventsFor(o){
    const raw=[...(o.events||[]),...(o.announcements||[]),...Object.entries(o.milestones||{}).map(([k,e])=>({...e,type:e.type||k}))];
    return raw.filter(approved).sort((a,b)=>published(b).localeCompare(published(a)));
  }
  function collect(opportunities,today=madridDate()){
    const out=new Map();
    const add=(o,kind,date,url,detail='')=>{
      if(!validDate(date)||date<today||!https(url))return;
      const key=o.id+'-'+kind+'-'+date;
      if(!out.has(key))out.set(key,{id:key,process:o.id,kind,date,title:o.places>1&&!/\b\d+\s+(?:plazas|puestos|contratos)\b/i.test(o.title)?o.places+' plazas · '+o.title:o.title,organism:o.organism,url,detail});
    };
    for(const o of opportunities||[]){
      if(!o.id||!o.title||o.published===false||o.closure||['cancelled','finished'].includes(o.derivedState))continue;
      const appState=String(o.applicationStatus||'').toLowerCase();
      if((o.derivedState==='open'&&!['closed','cerrada','cerrado'].includes(appState))||(o.derivedState==='published'&&['open','abierto','abierta'].includes(appState))){
        const u=[o.deadlineSourceUrl,o.applicationStatusSourceUrl,o.applicationSourceUrl,o.boeUrl,o.url].find(https);
        const detail=/nuevo (?:periodo|plazo)|rectificar[aá] las bases|rectificaci[oó]n.*nuevo/i.test(String(o.period||'')+' '+String(o.applicationNote||''))?'El organismo ha anunciado cambios de plazo. Consulta el expediente antes de inscribirte.':'';
        add(o,'inscripcion',o.applicationsEndOn,u,detail);
      }
      const events=eventsFor(o);
      const exams=events.filter(e=>EXAM_TYPES.has(type(e)));
      if(exams.length&&!['key','results'].includes(o.derivedState)){
        const newest=published(exams[0]);
        for(const e of exams.filter(e=>published(e)===newest)){
          const date=parseExam(e),time=title(e).match(/a\s+las\s*(\d{1,2}:\d{2})/i);
          add(o,'examen',date,e.url,time?'Hora indicada: '+time[1]+'. Consulta la sede en el anuncio.':'Consulta la hora y sede en el anuncio.');
        }
      }
      const corrections=events.filter(e=>LIST_TYPES.has(type(e)));
      if(corrections.length){
        const newest=published(corrections[0]);
        if(!events.some(e=>FINAL_LIST_TYPES.has(type(e))&&published(e)>=newest)&&!['key','results'].includes(o.derivedState)){
          for(const e of corrections.filter(e=>published(e)===newest))add(o,'subsanacion',parseCorrection(e),e.url,'Solo para participantes ya inscritos; no es una nueva inscripción.');
        }
      }
    }
    return [...out.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind)||a.title.localeCompare(b.title,'es'));
  }
  function calendarFile(events,now=new Date()){
    const escape=s=>String(s||'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
    const next=s=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10).replace(/-/g,'');};
    const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//OpoRadarCadiz//Calendario//ES','CALSCALE:GREGORIAN'];
    for(const e of events)lines.push('BEGIN:VEVENT','UID:'+e.id+'@oporadar-cadiz','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+e.date.replace(/-/g,''),'DTEND;VALUE=DATE:'+next(e.date),'SUMMARY:'+escape(TYPES[e.kind]+' · '+e.title),'DESCRIPTION:'+escape([e.organism,e.detail,'Comprueba posibles cambios: '+e.url].filter(Boolean).join('\n')),'URL:'+e.url,'END:VEVENT');
    lines.push('END:VCALENDAR');
    // RFC 5545 line folding uses octets, not JS character count.
    const enc=new TextEncoder();const fold=line=>{let parts=[],part='',n=0;for(const ch of line){let size=enc.encode(ch).length;if(n+size>75){parts.push(part);part=' ';n=1;}part+=ch;n+=size;}parts.push(part);return parts.join('\r\n');};
    return lines.map(fold).join('\r\n')+'\r\n';
  }
  const api={TYPES,collect,madridDate,validDate,calendarFile,parseExam,parseCorrection};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.OpoCalendar=api;
})(typeof window==='undefined'?null:window);

(async()=>{
  if(typeof document==='undefined')return;
  const container=document.getElementById('calendar-list');if(!container)return;
  const filter=document.getElementById('calendar-type'),exportButton=document.getElementById('calendar-export'),summary=document.getElementById('calendar-summary');
  try{
    try{await window.OpoAccountReady;}catch{}
    const data=await window.OpoData.loadOpportunities(),api=window.OpoCalendar,today=api.madridDate(),all=api.collect(data.opportunities,today);
    const notice=document.getElementById('calendar-notice');
    if(data.source!=='supabase'){notice.hidden=false;notice.textContent='Mostramos una copia de respaldo; confirma las fechas en cada fuente.';}
    const savedBox=document.getElementById('calendar-saved');let saved=[];
    try{const parsed=JSON.parse(localStorage.getItem('oporadar:radar:saved:v1')||'[]');if(Array.isArray(parsed))saved=parsed;}catch{}
    const loggedIn=!!window.OpoAccount?.get?.();savedBox.disabled=!loggedIn;savedBox.setAttribute('aria-disabled',String(!loggedIn));
    const visible=()=>all.filter(e=>(filter.value==='all'||filter.value===e.kind)&&(!savedBox.checked||saved.includes(e.process)));
    const fmt=new Intl.DateTimeFormat('es-ES',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Madrid'});
    function render(){
      const items=visible();container.replaceChildren();summary.textContent=items.length+' '+(items.length===1?'fecha':'fechas')+' próximas';
      exportButton.disabled=!items.length;
      for(const e of items){
        const article=document.createElement('article');article.className='calendar-item';article.dataset.kind=e.kind;
        const date=document.createElement('time');date.dateTime=e.date;date.textContent=fmt.format(new Date(e.date+'T12:00:00Z'))+(e.date===today?' · HOY':'');
        const body=document.createElement('div'),badge=document.createElement('span');badge.className='calendar-badge';badge.textContent=api.TYPES[e.kind];
        const h=document.createElement('h3');h.textContent=e.title;
        const org=document.createElement('p');org.textContent=e.organism;
        body.append(badge,h,org);
        if(e.detail){const p=document.createElement('p');p.className='calendar-detail';p.textContent=e.detail;body.append(p);}
        const a=document.createElement('a');a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Fuente oficial ↗';body.append(a);article.append(date,body);container.append(article);
      }
      if(!items.length)container.textContent='No hay fechas futuras confirmadas en esta selección.';
    }
    filter.addEventListener('change',render);savedBox.addEventListener('change',render);render();
    exportButton.onclick=()=>{const items=visible();if(!items.length)return;const blob=new Blob([api.calendarFile(items)],{type:'text/calendar;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='oporadar-calendario.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
  }catch{container.textContent='No se ha podido cargar el calendario. Recarga para reintentar.';exportButton.disabled=true;}
})();
