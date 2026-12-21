import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../../web/aulas/subalterno/mis-errores/detalle-pedagogico-v1.js',import.meta.url),'utf8').replace(/wire\(\);\s*cargar\(\);\s*$/,'');
const context=vm.createContext({URL});
vm.runInContext(source,context);
test('Detalle educativo: texto de respuesta, explicación y norma, no datos técnicos',()=>{
 const html=context.renderCorreccion({
   respuestaAnterior:{letra:'B',texto:'Alternativa incorrecta'},
   respuestaCorrecta:{letra:'A',texto:'Alternativa correcta'},
   explicacion:'<script> texto de prueba',explicacionEstado:'VALIDADA',referenciaNormativa:'Artículo 3',urlOficial:'https://example.invalid/norma'
 });
 for(const text of ['Tu último fallo','B) Alternativa incorrecta','Respuesta correcta','A) Alternativa correcta','¿Por qué es correcta?','Artículo 3','Consultar normativa oficial','&lt;script&gt;'])assert.ok(html.includes(text),text);
 assert.ok(!html.includes('<script>'));
 const blank=context.renderCorreccion({respuestaAnterior:null,respuestaCorrecta:{letra:'C',texto:'Correcta'},explicacion:'BORRADOR',explicacionEstado:'PENDIENTE',urlOficial:'javascript:alert(1)'});
 assert.ok(blank.includes('La dejaste en blanco'));
 assert.ok(!blank.includes('BORRADOR'));
 assert.ok(!blank.includes('javascript:'));
});
