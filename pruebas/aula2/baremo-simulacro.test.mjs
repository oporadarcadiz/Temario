import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {test} from 'node:test';
const path=new URL('../../web/aulas/subalterno/simulacros/simulacros.js',import.meta.url);
function harness(){
 const elements=new Map();
 class Elem{constructor(){this.dataset={};this.children=[];this.hidden=false;this.textContent='';}append(...els){this.children.push(...els)}replaceChildren(){this.children=[]}focus(){}setAttribute(){}}
 const document={documentElement:{dataset:{base:'/aulas/subalterno'}},createElement:()=>new Elem(),getElementById(id){if(!elements.has(id))elements.set(id,new Elem());return elements.get(id)},querySelectorAll:()=>[]}
 const ctx=vm.createContext({document,window:{scrollTo(){}},URL,clearInterval,console});
 const src=fs.readFileSync(path,'utf8').replace(/void iniciar\(\);\s*$/,'globalThis.controls={baremoCadiz,mostrarResultado,est};');
 vm.runInContext(src,ctx);
 return {controls:ctx.controls,el:id=>document.getElementById(id)};
}
const casos=[
 [60,0,0,60,10,true],[36,24,0,60,5,true],[35,25,0,60,28.75/6,false],[36,0,24,60,5.6,true],[30,0,30,60,4.5,false],[0,60,0,60,0,false],[0,0,60,60,0,false],[11,0,9,20,5.05,true],[20,0,20,40,4.5,false],[24,16,0,40,5,true],[12,8,0,20,5,true]
];
for(const [a,f,b,n,nota,apto] of casos)test('baremo '+[a,f,b,n].join('/'),()=>{let {controls}=harness();let r=controls.baremoCadiz(a,f,b,n);assert.ok(Math.abs(r.nota-nota)<1e-10);assert.equal(r.apto,apto)});
for(const nums of [[36,23,0,60],[-1,61,0,60],[1,1,1,3],['36',24,0,60],[30,30,.1,60]])test('rechaza '+JSON.stringify(nums),()=>{assert.equal(harness().controls.baremoCadiz(...nums),null)});
for(const [a,f,b,n,nota,apto] of casos){
 test('pantalla de resultado '+[a,f,b,n].join('/'),()=>{
  let {controls,el}=harness();let preguntas=Array.from({length:n},(_,i)=>({id:String(i),opcion:i<a?0:i<a+f?1:null,respuesta:0,enunciado:'Pregunta ficticia '+i,opciones:['Uno','Dos','Tres','Cuatro']}));
  controls.mostrarResultado({estado:'FINALIZADA',modo:'simulacro',preguntas,aciertos:a,fallos:f,blancos:b,puntuacion:100*a/n},'Resultado del servidor');
  assert.match(el('notaCadiz').textContent,new RegExp(nota.toFixed(2).replace('.',',')+' / 10'));
  assert.equal(el('estadoCadiz').className,apto?'note good':'note error');assert.equal(el('revision').children.length,n);assert.equal(el('resultados').hidden,false);assert.equal(el('aciertos').textContent,String(a));assert.equal(el('fallos').textContent,String(f));assert.equal(el('blancos').textContent,String(b));
  assert.match(el('avisoResultado').textContent,/0,25.*0,10/);
 });
}
test('inconsistente no muestra nota',()=>{let {controls,el}=harness();controls.mostrarResultado({preguntas:[],aciertos:1,fallos:0,blancos:0},'Servidor');assert.equal(el('notaCadiz').textContent,'Calificación no disponible');assert.match(el('estadoCadiz').textContent,/No se puede calcular/)});
test('exhaustivo: todas las combinaciones de 20, 40 y 60',()=>{
 const {controls}=harness();let count=0;
 for(const n of [20,40,60])for(let a=0;a<=n;a++)for(let f=0;f<=n-a;f++){
  const b=n-a-f, net=a-f/4-b/10;
  const r=controls.baremoCadiz(a,f,b,n);
  assert.ok(Math.abs(r.puntos-net)<1e-10);
  assert.ok(Math.abs(r.nota-Math.max(0,10*net/n))<1e-10);
  assert.equal(r.apto,100*a-25*f-10*b>=50*n);count++;
 }
 assert.equal(count,2983);
});
