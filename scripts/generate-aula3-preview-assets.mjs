// Temporary preview only. Generate server-side public-UI bundle, no question/catalog data.
// Nothing from this bundle is copied into the static deployment.
import fs from 'node:fs/promises';import path from 'node:path';
const data={};
for(const entry of (await fs.readFile('scripts/aula3-public-files.txt','utf8')).split(/\r?\n/).filter(Boolean)){
 if(!/^[A-Za-z0-9._/-]+$/.test(entry)||entry.includes('..'))throw Error('Ruta inválida');
 data['/aulas/auxiliar/'+entry]=(await fs.readFile('web/aulas/auxiliar/'+entry)).toString('base64');
}
for(const name of ['index.html','admin.css','admin.js','model.mjs','manifest.webmanifest','icon.svg'])data['/admin-aulas/'+name]=(await fs.readFile('web/admin-aulas/'+name)).toString('base64');
data['/assets/marca-faro-dorado.jpg']=data['/aulas/auxiliar/assets/marca-faro-dorado.jpg'];
if((Buffer.from(data['/aulas/auxiliar/tests-por-temas/entrenador-radar-comentarios-aprobados.json'],'base64').toString('utf8').trim())!=='{}')throw Error('Banco no permitido');
const out='// GENERATED temporary preview UI: no private content.\nexport const assets=Object.freeze('+JSON.stringify(data)+');\n';
await fs.writeFile('scripts/aula3-preview-assets.generated.mjs',out);
console.log('Preview: '+Object.keys(data).length+' recursos privados de interfaz; '+out.length+' bytes en módulo servidor');
