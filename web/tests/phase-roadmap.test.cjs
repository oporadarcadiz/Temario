const assert=require('node:assert/strict');
const test=require('node:test');
const api=require('../phase-roadmap-20261224.js');
const today='2026-12-24',url='https://example.org/oficial';
const event=(type,title='Anuncio oficial',extra={})=>({type,title,url,officialPublishedOn:'2026-12-11',approved:true,publicado:true,...extra});
const base={publishedOn:'2026-08-27',url,processType:'opposition',applicationStatus:'closed'};
const stage=(r,state,id)=>api.build(r,state,today).stages.find(x=>x.id===id);
test('subsanación actual; fecha anunciada no es examen realizado',()=>{
 const r={...base,events:[event('lista_provisional','Lista provisional y corrección de exclusiones del 14 al 28/12/2026'),event('fecha_examen','Ejercicios el 21/02/2027 a las 08:30')]};
 assert.equal(stage(r,'exam','provisional').status,'done');
 assert.equal(stage(r,'exam','correction').status,'current');
 assert.match(stage(r,'exam','correction').note,/28\/12\/2026/);
 assert.equal(stage(r,'exam','definitive').status,'pending');
 assert.equal(stage(r,'exam','examdate').status,'done');
 assert.equal(stage(r,'exam','examheld').status,'pending');
});
test('plazo finalizado deja paso siguiente en amarillo',()=>{
 const r={...base,events:[event('lista_provisional','Lista provisional y subsanación del 10 al 20/12/2026')]};
 assert.equal(stage(r,'lists','correction').status,'done');
 assert.equal(stage(r,'lists','definitive').status,'current');
});
test('plazo abierto no se marca verde',()=>{
 const r={...base,applicationStatus:'open',applicationsStartOn:'2026-12-10',applicationsEndOn:'2026-12-30'};
 assert.equal(stage(r,'open','applications').status,'current');
});
test('fecha de prueba pasada no confirma realización',()=>{
 const r={...base,events:[event('fecha_examen','Examen el 20/12/2026')]};
 assert.notEqual(stage(r,'exam','examheld').status,'done');
 assert.match(stage(r,'exam','examheld').note,/sin confirmar/);
});
test('no incorporar hitos retirados, futuros o sin validar',()=>{
 for(const extra of [{retirado_en:'2026-12-20'},{approved:false},{publicado:false},{officialPublishedOn:'2027-01-02'},{url:'http://example.org'}]){
  assert.notEqual(stage({...base,events:[event('lista_definitiva','Lista definitiva',extra)]},'closed','definitive').status,'done');
 }
});
test('concurso puro sin examen ni plantilla',()=>{
 const r={...base,processType:'merit'};
 for (const id of ['examdate','examheld','key','claims','keyfinal'])assert.equal(stage(r,'closed',id).status,'na');
 assert.notEqual(stage(r,'closed','merit').status,'na');
});
test('concurso-oposición conserva méritos; bolsa termina en llamamientos',()=>{
 assert.notEqual(stage({...base,processType:'combined'},'closed','merit').status,'na');
 const s=api.build({...base,processType:'pool'},'closed',today).stages;
 assert.ok(s.some(x=>x.id==='calls'));assert.ok(!s.some(x=>x.id==='appointment'));
});
test('anulación no muestra fase actual o siguiente',()=>{
 const s=api.build({...base,events:[event('lista_provisional','Subsanación del 14 al 28/12/2026')]},'cancelled',today);
 assert.equal(s.halted,true);assert.ok(!s.stages.some(x=>x.status==='current'));
});
test('nombramiento no acredita incorporación',()=>{
 const r={...base,events:[event('nombramiento')]};
 assert.equal(stage(r,'finished','appointment').status,'done');
 assert.notEqual(stage(r,'finished','join').status,'done');
});
test('ausencia de evidencia antes de hito confirmado no se marca completada',()=>{
 const r={...base,events:[event('lista_definitiva')]};
 assert.equal(stage(r,'lists_final','provisional').status,'unknown');
});
test('fechas inválidas no se aceptan',()=>{
 assert.equal(api.parseCorrection(event('lista_provisional','Subsanación del 10 al 31/02/2026')),'');
 assert.equal(api.parseExam(event('fecha_examen','Examen el 31/02/2027')),'');
});
