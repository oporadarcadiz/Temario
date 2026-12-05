const STORE='oporadar-tema1-fallos-v1';
const audios=[
 ['Fechas y mapa de la Constitución','Microaudio · aprox. 3:30–5:00 min'],
 ['Título Preliminar','Microaudio · aprox. 3:30–5:00 min'],
 ['Derechos fundamentales','Microaudio · aprox. 3:30–5:00 min'],
 ['Resto del Título I','Microaudio · aprox. 3:30–5:00 min'],
 ['Corona','Microaudio · aprox. 3:30–5:00 min'],
 ['Cortes Generales','Microaudio · aprox. 3:30–5:00 min'],
 ['Gobierno y relaciones con las Cortes','Microaudio · aprox. 3:30–5:00 min'],
 ['Poder Judicial y Economía/Hacienda','Microaudio · aprox. 3:30–5:00 min'],
 ['Organización Territorial','Microaudio · aprox. 3:30–5:00 min'],
 ['Tribunal Constitucional, reforma y disposiciones','Microaudio · aprox. 3:30–5:00 min'],
 ['Repaso completo del Tema 1','Audio largo final · aprox. 25–35 min']
];
const videos=[
 ['Fechas y mapa de la Constitución','Vídeo temático · aprox. 3–6 min'],
 ['Título Preliminar','Vídeo temático · aprox. 3–6 min'],
 ['Derechos fundamentales','Vídeo temático · aprox. 3–6 min'],
 ['Resto del Título I','Vídeo temático · aprox. 3–6 min'],
 ['Corona','Vídeo temático · aprox. 3–6 min'],
 ['Cortes Generales','Vídeo temático · aprox. 3–6 min'],
 ['Gobierno y relaciones con las Cortes','Vídeo temático · aprox. 3–6 min'],
 ['Poder Judicial y Economía/Hacienda','Vídeo temático · aprox. 3–6 min'],
 ['Organización Territorial','Vídeo temático · aprox. 3–6 min'],
 ['Tribunal Constitucional, reforma y disposiciones','Vídeo temático · aprox. 3–6 min'],
 ['Repaso completo del Tema 1','Vídeo completo final · recorrido de todo el tema']
];
const cards=[['Estructura','Preámbulo, Título Preliminar, Títulos, capítulos y disposiciones.'],['Datos','Fechas, artículos, mayorías, números y plazos.'],['Conceptos','Órganos, funciones, derechos y relaciones entre instituciones.'],['Traduce el jurídico','Expresiones constitucionales explicadas con palabras claras y una sola idea cada vez.']];
const games=['Tarjetas Radar','Traduce el jurídico','Detecta el error','Completa la norma','Mapa constitucional','Test Tema 1 · selección mixta'];
const practice=[{id:'art1-soberania',block:'Título Preliminar',text:'Según el artículo 1.2, la soberanía nacional reside en:',options:['El pueblo español','Las Cortes Generales','El Rey','El Gobierno'],answer:0,why:'La respuesta literal es: «La soberanía nacional reside en el pueblo español».',kind:'PRACTICA · OpoRadar'}];
const mock=[...practice,{id:'art140',block:'Organización territorial',text:'La Constitución garantiza la autonomía de:',options:['Las Comunidades Autónomas únicamente','Los municipios','Las provincias únicamente','Las diputaciones'],answer:1,why:'El artículo 140 garantiza la autonomía de los municipios.',kind:'TIPO EXAMEN · OpoRadar'},{id:'tc12',block:'Tribunal Constitucional',text:'¿Cuántos miembros componen el Tribunal Constitucional?',options:['10','11','12','15'],answer:2,why:'El Tribunal Constitucional se compone de 12 miembros.',kind:'TIPO EXAMEN · OpoRadar'}];
function escapeHtml(value){return String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function itemHTML(title,meta,body,button){return `<article class="item"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(body||'Disponible próximamente.')}</p><div class="meta"><span class="chip">${escapeHtml(meta)}</span><span class="chip gray">Próximamente</span></div>${button||''}</article>`;}
function mountList(id,data,body='El contenido se añadirá aquí sin cambiar esta URL.',action='Reproducir') {const root=document.getElementById(id);if(root)root.innerHTML=data.map((x,i)=>itemHTML(`${i+1}. ${x[0]}`,x[1],body,`<button class="resource-button" disabled>${action}</button>`)).join('');}
function readFailures(){try{const data=JSON.parse(localStorage.getItem(STORE)||'[]');return Array.isArray(data)?data.filter(x=>x&&typeof x.id==='string'):[]}catch{return[]}}
function recordFailure(question,correct){let all=readFailures().filter(x=>x.id!==question.id);if(!correct)all.unshift({id:question.id,text:question.text,block:question.block,at:Date.now(),count:(readFailures().find(x=>x.id===question.id)?.count||0)+1});try{localStorage.setItem(STORE,JSON.stringify(all.slice(0,100)))}catch{}}
function enableFocus(question){const segments=question.text.match(/.{1,34}(?:\s|$)/g)||[question.text];return segments.map((s,i)=>`<span class="chip gold">${i+1}. ${escapeHtml(s.trim())}</span>`).join(' ')}
function startPractice(){const root=document.getElementById('practice-root');if(!root)return;const q=practice[0];root.innerHTML=`<span class="kicker">${q.kind}</span><div class="question"><button class="tab" id="focusBtn" aria-pressed="false">Modo foco</button><p id="focusText" class="hidden"></p><h2>${escapeHtml(q.text)}</h2><div class="choices">${q.options.map((o,i)=>`<button class="choice" data-i="${i}">${String.fromCharCode(65+i)}. ${escapeHtml(o)}</button>`).join('')}</div><p class="status-line" aria-live="polite"></p></div>`;root.querySelector('#focusBtn').onclick=e=>{const on=e.currentTarget.getAttribute('aria-pressed')==='true';e.currentTarget.setAttribute('aria-pressed',String(!on));const p=root.querySelector('#focusText');p.classList.toggle('hidden',on);p.innerHTML=enableFocus(q)};root.querySelectorAll('.choice').forEach(btn=>btn.onclick=()=>{const chosen=+btn.dataset.i,ok=chosen===q.answer;root.querySelectorAll('.choice').forEach((b,i)=>{b.disabled=true;if(i===q.answer)b.classList.add('correct');if(i===chosen&&!ok)b.classList.add('wrong')});recordFailure(q,ok);root.querySelector('.status-line').textContent=(ok?'Correcto. ':'Todavía no. ')+q.why});}
function startMock(){const root=document.getElementById('mock-root');if(!root)return;const reviewOnly=new URLSearchParams(window.location.search).get('modo')==='errores';const pendingIds=new Set(readFailures().map(x=>x.id));let index=0,answers=[],deck=reviewOnly?mock.filter(q=>pendingIds.has(q.id)):mock;if(!deck.length){root.innerHTML='<p role="status">No tienes fallos pendientes de esta demostración. Puedes practicar de nuevo las tres preguntas gratuitas.</p><a class="resource-button" href="./">Volver a la demostración</a>';return;}function draw(){if(index===deck.length){const correct=answers.filter((a,i)=>a===deck[i].answer).length,blank=answers.filter(a=>a===null).length,wrong=answers.filter((a,i)=>a!==null&&a!==deck[i].answer).length,percent=Math.round(correct/deck.length*100);const groups={};deck.forEach((q,i)=>{groups[q.block]||(groups[q.block]={ok:0,total:0});groups[q.block].total++;if(answers[i]===q.answer)groups[q.block].ok++});const pending=deck.filter((q,i)=>answers[i]!==q.answer);root.innerHTML=`<span class="kicker">SIMULACRO DE PRÁCTICA · OpoRadar</span><h2>Resultado</h2><div class="score-grid"><div class="score"><b>${correct}</b><span>Aciertos</span></div><div class="score"><b>${wrong}</b><span>Fallos</span></div><div class="score"><b>${blank}</b><span>En blanco</span></div><div class="score"><b>${percent}%</b><span>Resultado</span></div></div><div class="notice"><strong>Dominio por bloques</strong><br>${Object.entries(groups).map(([k,v])=>`${escapeHtml(k)}: ${v.ok}/${v.total}`).join('<br>')}</div>${pending.length?'<button id="mockRetry" class="resource-button">Repetir '+pending.length+' fallos y preguntas en blanco</button>':'<p class="notice">¡Has completado todas las preguntas correctamente!</p>'}<div class="recap"><strong>Corrección de la ronda</strong>${deck.map((q,i)=>answers[i]===q.answer?'':'<p><b>'+escapeHtml(q.text)+'</b><br>Respuesta correcta: '+escapeHtml(q.options[q.answer])+'<br>'+escapeHtml(q.why||'')+'</p>').join('')}</div><div class="recap"><a class="resource-button" href="./">Repetir la demostración de 3 preguntas</a> <a class="resource-button" href="../mis-fallos/">Ver mis fallos guardados</a></div>`;if(pending.length)root.querySelector("#mockRetry").onclick=()=>{deck=pending;index=0;answers=[];draw()};return}const q=deck[index];root.innerHTML=`<span class="kicker">Pregunta ${index+1} de ${deck.length} · ${q.kind}</span><div class="question"><h2>${escapeHtml(q.text)}</h2><div class="choices">${q.options.map((o,i)=>`<button class="choice" data-i="${i}">${String.fromCharCode(65+i)}. ${escapeHtml(o)}</button>`).join('')}</div><button class="resource-button" id="blank">Dejar en blanco</button></div>`;root.querySelectorAll('.choice').forEach(btn=>btn.onclick=()=>{const chosen=+btn.dataset.i;recordFailure(q,chosen===q.answer);answers.push(chosen);index++;draw()});root.querySelector('#blank').onclick=()=>{recordFailure(q,false);answers.push(null);index++;draw()}}draw()}
function showFailures(){
 const root=document.getElementById('fail-root');if(!root)return;
 const items=readFailures();
 if(!items.length){root.innerHTML='<div class="empty">No tienes fallos guardados en este navegador. Practica las tres preguntas gratuitas y los fallos aparecerán aquí para repasarlos.</div><a class="resource-button" href="../simulacro/">Practicar demostración gratuita</a>';return;}
 const now=Date.now(),day=86400000;
 const today=items.filter(x=>Number.isFinite(x.at)&&now-x.at<day);
 const recent=items.filter(x=>Number.isFinite(x.at)&&now-x.at<7*day);
 const recurrent=items.filter(x=>x.count>1);
 const demoFailures=items.filter(x=>mock.some(q=>q.id===x.id));
 const blocks=items.map(x=>{
  const question=mock.find(q=>q.id===x.id);
  const explanation=question?'<details><summary>Ver respuesta y explicación</summary><p><strong>'+escapeHtml(question.options[question.answer])+'</strong> · '+escapeHtml(question.why)+'</p></details>':'';
  return '<article class="item"><h2>'+escapeHtml(x.block||'Práctica')+'</h2><p>'+escapeHtml(x.text||'Pregunta de entrenamiento')+'</p><div class="meta"><span class="chip">'+(Number(x.count)||1)+' intento(s) con fallo</span></div>'+explanation+'</article>';
 }).join('');
 root.innerHTML='<div class="score-grid"><div class="score"><b>'+today.length+'</b><span>Fallos de hoy</span></div><div class="score"><b>'+recent.length+'</b><span>Fallos recientes</span></div><div class="score"><b>'+recurrent.length+'</b><span>Fallos recurrentes</span></div></div><div class="grid">'+blocks+'</div>'+(demoFailures.length?'<a class="resource-button" href="../simulacro/?modo=errores">Repasar '+demoFailures.length+' pregunta(s) pendientes</a>':'')+'<button id="clearFailures" class="resource-button">Borrar historial local</button>';
 root.querySelector('#clearFailures').onclick=()=>{localStorage.removeItem(STORE);showFailures()};
}
