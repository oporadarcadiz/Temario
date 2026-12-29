'use strict';
const $=id=>document.getElementById(id),processId=new URLSearchParams(location.search).get('proceso'),labels={open:'Plazo abierto según última revisión',lists:'Proceso en listas',exam:'Pendiente de examen',published:'Convocatoria publicada'};
async function load(){try{const response=await fetch('/assets/convocatorias.json');if(!response.ok)throw Error();const data=await response.json(),item=(data.opportunities||[]).find(value=>value.id===processId);if(!item)throw Error();document.title=`${item.title} · OpoRadarCádiz`;$('route-organism').textContent=item.organism;$('route-title').textContent=item.title;const today=new Date().toISOString().slice(0,10),outdated=item.state==='open'&&(!item.reviewBefore||today>=item.reviewBefore);$('route-state').textContent=`${outdated?'Estado pendiente de actualizar':labels[item.state]||'En seguimiento'} · ${item.period||'Consulta las bases oficiales.'}${outdated?' · Verifica el estado en la fuente oficial.':''}`;$('route-bases').href=item.url;$('route-loading').hidden=true;$('route-detail').hidden=false;}catch{$('route-loading').hidden=true;$('route-error').hidden=false;}}
const DAY=86400000;
function localDay(date=new Date()){return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/DAY;}
function parseDay(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;const millis=Date.parse(value+'T00:00:00Z');if(!Number.isFinite(millis)||new Date(millis).toISOString().slice(0,10)!==value)return NaN;return millis/DAY;}
function isoDay(day){return new Date(day*DAY).toISOString().slice(0,10);}
function makePlan(today,exam,topics,days){
 if(!Number.isInteger(exam)||exam<=today||exam-today>3660)throw Error('Indica una fecha de examen futura y dentro de los próximos 10 años.');
 if(!Number.isInteger(topics)||topics<1||topics>1000)throw Error('Escribe entre 1 y 1.000 temas pendientes.');
 if(!days.size)throw Error('Selecciona al menos un día para estudiar.');
 const available=[];for(let d=today;d<exam;d++)if(days.has(new Date(d*DAY).getUTCDay()))available.push(d);
 if(!available.length)throw Error('No hay días de estudio seleccionados antes del examen.');
 const reserved=available.length>=3?Math.max(1,Math.floor(available.length*.2)):0;
 const study=Math.min(topics,available.length-reserved),review=available.length-study;
 const low=Math.floor(topics/study),extra=topics%study;
 let next=1;
 const entries=available.map((day,i)=>{if(i>=study)return {day,review:true};const count=low+(i<extra?1:0),first=next;next+=count;return {day,first,last:next-1,count};});
 return {available:available.length,study,review,low,high:low+(extra?1:0),entries};
}
function initPlanner(){
 document.body.classList.add('planner-mode');$('route-loading').hidden=true;$('planner').hidden=false;
 const form=$('planner-form'),date=$('exam-date'),topics=$('topic-count');
 date.min=isoDay(localDay()+1);date.max=isoDay(localDay()+3660);
 form.addEventListener('submit',e=>{e.preventDefault();$('planner-error').hidden=true;$('planner-result').hidden=true;
 try{
 const p=makePlan(localDay(),parseDay(date.value),Number(topics.value),new Set([...form.querySelectorAll('input[type=checkbox]:checked')].map(el=>Number(el.value))));
 $('planner-target').textContent=(p.low===p.high?p.low:p.low+'–'+p.high)+(p.high===1?' tema':' temas')+' por día de estudio';
 $('planner-explain').textContent='Completa los '+Number(topics.value)+' temas pendientes en '+p.study+' días. '+(p.review?'Dedica los '+p.review+' días restantes a repasar y hacer simulacros.':'Incluye pequeños repasos al final de cada sesión.');
 $('planner-days').textContent=p.available;$('planner-review').textContent=p.review;
 $('planner-warning').hidden=p.high<=3&&p.review>0;
 $('planner-warning').textContent=p.high>3?'Es un ritmo exigente: valora añadir algún día de estudio. Si tus temas son largos, divide cada uno en bloques.':'Queda poco margen: prioriza los conceptos esenciales y los errores frecuentes.';
 const list=$('planner-calendar');list.replaceChildren();const fragment=document.createDocumentFragment(),fmt=new Intl.DateTimeFormat('es-ES',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
 for(const entry of p.entries){const li=document.createElement('li'),day=document.createElement('span'),work=document.createElement('strong');day.textContent=fmt.format(new Date(entry.day*DAY));work.textContent=entry.review?'Repaso y tests':entry.first===entry.last?'Tema pendiente '+entry.first:'Temas pendientes '+entry.first+'–'+entry.last;li.append(day,work);fragment.append(li);}
 list.append(fragment);$('planner-result').hidden=false;$('planner-result').focus({preventScroll:true});$('planner-result').scrollIntoView({block:'nearest'});
 }catch(err){$('planner-error').textContent=err.message;$('planner-error').hidden=false;}
 });
}
if(processId)load();else initPlanner();
