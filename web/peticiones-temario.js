'use strict';
(()=>{
 const form=document.getElementById('peticion-form');if(!form)return;
 const box=document.getElementById('peticion-status');
 form.addEventListener('submit',e=>{
 e.preventDefault();
 const name=document.getElementById('peticion-oposicion').value.trim(),org=document.getElementById('peticion-organismo').value.trim(),url=document.getElementById('peticion-bases').value.trim();
 if(!name||!org){box.textContent='Indica la oposición y el organismo.';box.hidden=false;return;}
 if(url&&!/^https?:\/\//i.test(url)){box.textContent='El enlace a las bases debe empezar por https:// o http://.';box.hidden=false;return;}
 const body=['Hola, OpoRadar Cádiz:','Me interesa un temario para esta oposición:','','Oposición: '+name,'Organismo: '+org,'Bases: '+(url||'No facilitadas'),'','Gracias.'].join('\n');
 const mail='mailto:oporadarcadiz@gmail.com?subject='+encodeURIComponent('Solicitud de temario: '+name.replace(/[\r\n]/g,' '))+'&body='+encodeURIComponent(body);
 box.textContent='Si no se abre tu aplicación de correo, puedes enviarlo a oporadarcadiz@gmail.com.';box.hidden=false;location.href=mail;
 });
})();
