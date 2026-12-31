export const CLASSES=Object.freeze([
 {id:1,title:'Constitución Española',subtitle:'Temario y recursos',color:'#846B37',api:null},
 {id:2,title:'Subalterno y Conserje',subtitle:'Ayuntamiento de Cádiz',color:'#136890',api:'/aulas/subalterno/api'},
 {id:3,title:'Auxiliar Administrativo',subtitle:'Diputación de Cádiz',color:'#7555A1',api:'/aulas/auxiliar/api'},
 {id:4,title:'TAG A1',subtitle:'Diputación de Cádiz',color:'#08746D',api:'/aulas/tag/api'},
 {id:5,title:'Auxiliar Administrativo SAS C2',subtitle:'Servicio Andaluz de Salud',color:'#16799B',api:'/aulas/sas-c2/api'}
]);
export function count(value){return Number.isSafeInteger(value)&&value>=0?value:null}
export function summary(data){const active=CLASSES.filter(a=>a.api),arr=active.map(a=>count(data[a.id]));return arr.some(n=>n===null)?null:arr.reduce((a,b)=>a+b,0)}
export function route(a,path){if(!CLASSES.includes(a)||!a.api||!(/^(?:\/admin\/(?:resumen|muestra-descargas|muestra-clics-amazon|muestras-coleccion)|\/admin\/solicitudes\?estado=(?:PENDIENTE|AUTORIZADA|RECHAZADA)?|\/admin\/justificante\/[A-Za-z0-9_-]+|\/admin\/solicitudes\/[A-Za-z0-9_-]+\/(?:autorizar|rechazar))$/.test(path)))throw Error('Ruta inválida');return a.api+path}
export function tokens(storage){try{return [...new Set([storage.getItem('aula2_access_token'), storage.getItem('aula3_access_token'), storage.getItem('aula4_access_token')].filter(s=>typeof s==='string'&&s.length>0))]}catch(_){return []}}

