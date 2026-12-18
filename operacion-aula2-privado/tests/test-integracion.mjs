import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = process.env.AULA2_ROOT || 'C:/OpoRadarCadiz-OpenCode/_desarrollo/aula2-subalterno/madre-local/integracion';
const FN = process.env.AULA2_FN || path.join(ROOT, 'functions/aulas/subalterno/api/[[path]].js');
const PUB = process.env.AULA2_PUBLIC || path.join(ROOT, 'public');
const BANCO_LOCAL = process.env.AULA2_BANCO_LOCAL;
if (!BANCO_LOCAL) throw new Error('Define AULA2_BANCO_LOCAL con la ruta al banco privado de 1.150 preguntas.');
const banco = JSON.parse(fs.readFileSync(BANCO_LOCAL, 'utf8'));
if (banco.length !== 1150) throw new Error('El banco local no tiene 1.150 preguntas.');
const { onRequest } = await import('file:///' + FN.replace(/\\/g, '/'));

const USUARIOS = {
  'tok-a': { id: '11111111-1111-4111-8111-111111111111', email: 'comprador@ejemplo.es' },
  'tok-b': { id: '22222222-2222-4222-8222-222222222222', email: 'otro@ejemplo.es' },
  'tok-no': { id: '33333333-3333-4333-8333-333333333333', email: 'sin@ejemplo.es' }
};
const tablas = { aula2_autorizacion: [], aula2_progreso_pregunta: [], aula2_test_sesion: [], aula2_test_intento: [], aula2_banco_preguntas: banco };
for (const u of Object.values(USUARIOS)) if (u.email !== 'sin@ejemplo.es') tablas.aula2_autorizacion.push({ user_id: u.id, estado: 'ACTIVA' });
const uuid = () => 'x-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);

function filtros(qs) {
  const out = {};
  for (const part of qs.replace(/^\?/, '').split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    const k = decodeURIComponent(part.slice(0, i));
    const v = decodeURIComponent(part.slice(i + 1));
    if (v.startsWith('eq.')) out[k] = v.slice(3);
    else if (v.startsWith('in.')) out[k] = v.slice(3).replace(/[()]/g, '').split(',');
  }
  return out;
}
function aplicar(rows, f, url) {
  let out = rows.filter((r) => Object.entries(f).every(([k, v]) => Array.isArray(v) ? v.includes(String(r[k])) : String(r[k]) === String(v)));
  const order = url.searchParams.get('order');
  if (order && order.includes('.')) { const [k, dir] = order.split('.'); out = out.slice().sort((a, b) => String(a[k] || '').localeCompare(String(b[k] || '')) * (dir === 'desc' ? -1 : 1)); }
  const offset = Number(url.searchParams.get('offset') || 0);
  if (offset) out = out.slice(offset);
  const limit = Number(url.searchParams.get('limit') || 0);
  if (limit) out = out.slice(0, limit);
  return out;
}
const fetchReal = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  const met = (init.method || 'GET').toUpperCase();
  if (url.pathname === '/auth/v1/user') {
    const tok = String(init.headers?.Authorization || '').replace(/^Bearer\s+/i, '');
    const u = USUARIOS[tok];
    return new Response(u ? JSON.stringify(u) : '{}', { status: u ? 200 : 401, headers: { 'content-type': 'application/json' } });
  }
  if (url.pathname.startsWith('/auth/v1/')) return new Response(JSON.stringify({ access_token: 'tok-a', user: USUARIOS['tok-a'] }), { status: 200, headers: { 'content-type': 'application/json' } });
  const nombre = url.pathname.split('/').pop();
  const tabla = tablas[nombre];
  if (!tabla) return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  if (met === 'GET') return new Response(JSON.stringify(aplicar(tabla, filtros(url.search), url)), { status: 200, headers: { 'content-type': 'application/json' } });
  const body = JSON.parse(init.body || '{}');
  if (met === 'POST') {
    if (nombre === 'aula2_test_sesion') { const row = { id: uuid(), ...body }; tabla.push(row); return new Response(JSON.stringify([row]), { status: 201, headers: { 'content-type': 'application/json' } }); }
    if (nombre === 'aula2_test_intento') {
      const found = tabla.find((r) => r.sesion_id === body.sesion_id && r.pregunta_uid === body.pregunta_uid);
      if (!found) tabla.push({ id: uuid(), respondida_en: new Date().toISOString(), ...body });
      return new Response('', { status: 201, headers: { 'content-type': 'application/json' } });
    }
    if (nombre === 'aula2_progreso_pregunta') {
      const found = tabla.find((r) => r.user_id === body.user_id && r.pregunta_uid === body.pregunta_uid);
      if (found) Object.assign(found, body); else tabla.push({ ...body });
      return new Response('', { status: 201, headers: { 'content-type': 'application/json' } });
    }
  }
  if (met === 'PATCH') {
    const f = filtros(url.search);
    for (const r of aplicar(tabla, f, url)) Object.assign(r, body);
    return new Response('', { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
};

const ENV = { SUPABASE_URL: 'https://mock.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-role-de-prueba', SUPABASE_ANON_KEY: 'anon-de-prueba' };
async function llamar(ruta, { metodo = 'GET', token = 'tok-a', body } = {}) {
  const req = new Request('https://oporadar-cadiz.pages.dev/aulas/subalterno/api' + ruta, {
    method: metodo,
    headers: Object.assign({ Accept: 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}, body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  const res = await onRequest({ request: req, env: ENV, params: {} });
  return { status: res.status, data: await res.json() };
}
const sinClaves = (s) => !JSON.stringify(s).match(/"(correcta|respuestaCorrecta|letraCorrecta|respuesta)"\s*:/);

test('acceso: sin token, autorizado y no autorizado', async () => {
  const anon = await llamar('/sesion', { token: '' });
  assert.equal(anon.data.autenticado, false);
  const okUser = await llamar('/sesion');
  assert.equal(okUser.data.autorizado, true);
  assert.equal(okUser.data.usuario.id, USUARIOS['tok-a'].id);
  const no = await llamar('/sesion', { token: 'tok-no' });
  assert.equal(no.data.autorizado, false);
  const bloqueado = await llamar('/catalogo', { token: 'tok-no' });
  assert.equal(bloqueado.status, 403);
  assert.equal(bloqueado.data.error.code, 'NO_AUTORIZADO');
});

test('banco definitivo: 1150 preguntas, diez temas y sin claves públicas', async () => {
  const cat = await llamar('/catalogo');
  assert.equal(cat.data.total, 1150);
  assert.equal(cat.data.catalogo.totalPreguntas, 1150);
  assert.equal(cat.data.temas.length, 10);
  const publico = JSON.parse(fs.readFileSync(path.join(PUB, 'catalogo-publico.json'), 'utf8'));
  assert.equal(publico.total, 1150);
  for (const f of fs.readdirSync(PUB)) {
    const full = path.join(PUB, f);
    if (fs.statSync(full).isFile() && /\.(js|json|html|css)$/.test(f)) {
      const t = fs.readFileSync(full, 'utf8');
      assert.ok(!/SUPABASE_SERVICE_ROLE_KEY|service_role|eyJhbGciOi/.test(t), 'secreto en ' + f);
    }
  }
});

test('F2 test aleatorio: preguntas sin clave, corrección solo al finalizar', async () => {
  const creado = await llamar('/aula/test', { metodo: 'POST', body: { modo: 'test', cantidad: 12, temaId: 0, seleccion: 'balanced' } });
  assert.equal(creado.status, 200);
  const s = creado.data.sesion;
  assert.equal(s.modo, 'test');
  assert.equal(s.preguntas.length, 12);
  assert.equal(new Set(s.preguntas.map((q) => q.id)).size, 12);
  assert.ok(sinClaves(s), 'el navegador recibió claves antes de corregir');
  const respuestas = Object.fromEntries(s.preguntas.slice(0, 5).map((q) => [q.id, 0]));
  const fin = await llamar('/aula/test/' + s.id + '/finalizar', { metodo: 'POST', body: { respuestas } });
  assert.equal(fin.data.resultado.estado, 'FINALIZADA');
  assert.equal(fin.data.resultado.preguntas.length, 12);
  assert.ok(fin.data.resultado.preguntas.every((q) => Number.isInteger(q.respuesta)));
  const prog = await llamar('/aula/progreso');
  assert.ok(prog.data.progreso.sesiones.some((x) => x.id === s.id));
});

test('F3 simulacro: reloj de servidor, guardado y caducidad', async () => {
  const creado = await llamar('/aula/test', { metodo: 'POST', body: { modo: 'simulacro', cantidad: 20, temaId: 0, duracionMinutos: 1 } });
  const s = creado.data.sesion;
  assert.ok(s.expiraAt && Date.parse(s.expiraAt) > Date.now());
  assert.ok(sinClaves(s));
  const guardado = await llamar('/aula/test/' + s.id + '/guardar', { metodo: 'POST', body: { preguntaId: s.preguntas[0].id, opcion: 1 } });
  assert.equal(guardado.data.guardado, true);
  await llamar('/aula/test/' + s.id + '/guardar', { metodo: 'POST', body: { preguntaId: s.preguntas[1].id, opcion: 2 } });
  const fin = await llamar('/aula/test/' + s.id + '/finalizar', { metodo: 'POST', body: {} });
  assert.equal(fin.data.resultado.preguntas.length, 20);
  assert.equal(fin.data.resultado.preguntas.filter((q) => q.opcion !== null && q.opcion !== undefined).length, 2);
  // forzar caducidad
  const ses = tablas.aula2_test_sesion.find((r) => r.id === s.id);
  ses.estado = 'EN_CURSO';
  ses.expira_en = new Date(Date.now() - 1000).toISOString();
  const tarde = await llamar('/aula/test/' + s.id + '/guardar', { metodo: 'POST', body: { preguntaId: s.preguntas[0].id, opcion: 0 } });
  assert.equal(tarde.status, 409);
  assert.equal(tarde.data.error.code, 'TIEMPO_AGOTADO');
});

test('F1 tests por temas: crear, responder y finalizar con modo GUIADO', async () => {
  const creado = await llamar('/sesion', { metodo: 'POST', body: { temas: [1], cantidad: 8, modo: 'GUIADO', procedencia: 'AMBAS' } });
  const s = creado.data.sesion;
  assert.equal(s.modo, 'GUIADO');
  assert.equal(s.preguntas.length, 8);
  assert.ok(s.preguntas.every((q) => q.idPregunta));
  const q = s.preguntas[0];
  const resp = await llamar('/sesion/' + s.id + '/responder', { metodo: 'POST', body: { idPregunta: q.idPregunta, opcion: 'A' } });
  assert.ok(['ACIERTO', 'ERROR'].includes(resp.data.resultado));
  const fin = await llamar('/sesion/' + s.id + '/finalizar', { metodo: 'POST', body: {} });
  assert.equal(fin.data.resumen.total, 8);
  assert.equal(fin.data.resumen.aciertos + fin.data.resumen.errores + fin.data.resumen.blancos, 8);
});

test('F4 mis errores: solo errores reales y repaso persistente', async () => {
  const errores = await llamar('/aula/errores');
  assert.ok(Array.isArray(errores.data.errores));
  assert.ok(errores.data.errores.length > 0);
  assert.ok(errores.data.errores.every((e) => ['ERROR', 'BLANCO'].includes(e.ultimo_resultado)));
  const ids = errores.data.errores.slice(0, 3).map((e) => e.idPregunta);
  const repaso = await llamar('/aula/test', { metodo: 'POST', body: { modo: 'repaso_errores', ids } });
  assert.equal(repaso.data.sesion.preguntas.length, ids.length);
  assert.deepEqual(repaso.data.sesion.preguntas.map((q) => q.id).sort(), ids.slice().sort());
});

test('aislamiento entre cuentas y sin secretos en el despliegue', async () => {
  const creado = await llamar('/aula/test', { metodo: 'POST', body: { modo: 'test_aleatorio', cantidad: 5 } });
  const id = creado.data.sesion.id;
  const ajena = await llamar('/aula/test/' + id, { token: 'tok-b' });
  assert.equal(ajena.status, 404);
  const ini = await llamar('/auth/otp', { metodo: 'POST', token: '', body: { email: 'x@y.es' } });
  assert.equal(ini.data.enviado, true);
  const explicaciones = JSON.parse(fs.readFileSync(path.join(PUB, 'te-explicamos/explicaciones.json'), 'utf8'));
  const total = Array.isArray(explicaciones.explicaciones) ? explicaciones.explicaciones.length : (Array.isArray(explicaciones) ? explicaciones.length : Object.keys(explicaciones).length);
  assert.equal(total, 175);
  const normativa = JSON.parse(fs.readFileSync(path.join(PUB, 'normativa/datos/normativa.json'), 'utf8'));
  assert.equal(normativa.version, '2026.12.17-candidata-V22-motor-original');
});

test.after(() => { globalThis.fetch = fetchReal; });
