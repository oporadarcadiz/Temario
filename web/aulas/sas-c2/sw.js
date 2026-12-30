// PWA de SAS C2. No cachea respuestas, justificantes, tokens ni contenido del aula.
// Nunca sustituye una API fallida por datos de sesión de otro usuario.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(url.origin!==self.location.origin||!url.pathname.startsWith('/aulas/sas-c2/'))return;event.respondWith(fetch(event.request,{cache:'no-store'}))});
