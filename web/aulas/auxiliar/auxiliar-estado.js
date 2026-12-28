fetch('/aulas/auxiliar/api/health',{cache:'no-store'}).then(r=>r.json()).then(d=>{if(d.estado==='ok')document.getElementById('auxiliar-preview-note').hidden=true}).catch(()=>{});
