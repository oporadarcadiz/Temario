'use strict';
(()=>{const b=document.getElementById('tag-salir-portada');b?.addEventListener('click',()=>{const btn=document.getElementById('a2-salir')||document.getElementById('a2-logout-form');if(btn){btn.click();return;}location.href='solicitud-acceso.html';});})();
