fetch('/aulas/tag/api/health',{cache:'no-store'}).then(r=>r.json()).then(d=>{if(d.estado==='ok')document.getElementById('tag-preview-note').hidden=true}).catch(()=>{});
