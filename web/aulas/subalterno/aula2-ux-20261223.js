/* Solo presentación. La autorización y el token siguen en aula2-client.js/API. */
(function(){
 'use strict';
 const html=document.documentElement;
 const setState=(root)=>{
   const confirmed=root.querySelector('#a2-logout-form');
   const state=root.querySelector('.a2-head .a2-ok')?'autorizado':confirmed&&!confirmed.hidden?'confirmado':'visitante';
   html.dataset.a2UiState=state;
   const title=document.getElementById('titulo');
   if(document.body.classList.contains('a2-ux-home')&&title){
     title.textContent=state==='autorizado'?'Tu plan de estudio':'Subalterno y Conserje · Cádiz';
     const desc=document.getElementById('intro-desc');
     if(desc)desc.textContent=state==='autorizado'?'Elige una modalidad.':'Entrena las 1.150 preguntas del libro y repasa con nuestras fichas de estudio.';
     const gridTitle=document.getElementById('grid-title');if(gridTitle)gridTitle.textContent=state==='autorizado'?'Las siete modalidades':'Modalidades de práctica';
     document.querySelectorAll('.cta-label').forEach(el=>{el.textContent=state==='autorizado'?el.dataset.practice:(el.dataset.preview||'Ver modalidad');});
   }
   if(document.body.classList.contains('a2-ux-request')&&state!=='visitante'&&!root.dataset.uxCollapsedAfterAccess){
     root.dataset.uxCollapsedAfterAccess='1';const card=root.querySelector('#a2-card'),reopen=root.querySelector('#a2-reopen');
     if(card&&reopen){card.hidden=true;reopen.hidden=false;}
   }
 };
 const mount=()=>{
   const root=document.getElementById('aula2-acceso');
   if(!root)return false;
   if(root.dataset.uxMounted)return true;
   root.dataset.uxMounted='1';
   const slot=document.getElementById('aula2-login-slot');
   if(slot)slot.appendChild(root);
   const reopen=root.querySelector('#a2-reopen'),card=root.querySelector('#a2-card'),msg=root.querySelector('#a2-msg');
   if(reopen)reopen.textContent='Entrar con mi correo / Mi cuenta';
   /* Do not hide a callback or expired-link error already shown by the original client. */
   if(!document.body.classList.contains('a2-ux-request')&&card&&reopen&&!msg?.textContent.trim()){
     card.hidden=true;reopen.hidden=false;
   }
   setState(root);
   const watcher=new MutationObserver(()=>setState(root));
   watcher.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
   return true;
 };
 function start(){
   html.dataset.a2UiState='visitante';
   if(mount())return;
   const watcher=new MutationObserver(()=>{if(mount())watcher.disconnect();});
   watcher.observe(document.body,{childList:true,subtree:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
