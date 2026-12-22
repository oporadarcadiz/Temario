import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { crearClienteMadre, crearMadreReal } from '../lib/madre-supabase.mjs';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U_SUSP = '33333333-3333-4333-8333-333333333333';
const SERVICE = 'VALOR_SINTETICO_REDACTADO';
const ANON = 'VALOR_SINTETICO_REDACTADO';
const TOKENS = new Map([
  ['jwt-u1', U1], ['jwt-u2', U2], ['jwt-susp', U_SUSP]
]);
const CATALOGO = [
  { questionId: 'A2-0001', id: 'A2-0001', tema_id: 1 },
  { questionId: 'A2-0002', id: 'A2-0002', tema_id: 1 },
  { questionId: 'A2-0003', id: 'A2-0003', tema_id: 2 }
];

function makeResponse(data, ok = true, status = ok ? 200 : 400) {
  const text = data === null ? '' : JSON.stringify(data);
  return { ok, status, text: async () => text, json: async () => data };
}

/** Supabase REST + GoTrue simulados; comprueba además qué credencial se usa. */
function crearFakeFetch() {
  const state = {
    aula2_autorizacion: [
      { user_id: U1, estado: 'ACTIVA' },
      { user_id: U2, estado: 'ACTIVA' },
      { user_id: U_SUSP, estado: 'SUSPENDIDA' }
    ],
    aula2_test_sesion: [], aula2_test_intento: [], aula2_progreso_pregunta: [], aula2_marcada: []
  };
  const seen = [];
  function filters(query) {
    const q = new URLSearchParams(query.replace(/^\?/, ''));
    return q;
  }
  function matches(row, q) {
    for (const [k, v] of q.entries()) {
      if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
      if (v.startsWith('eq.')) {
        if (String(row[k]) !== v.slice(3)) return false;
      } else if (v.startsWith('in.')) {
        const list = v.slice(3).replace(/^\(|\)$/g, '').split(',');
        if (!list.includes(String(row[k]))) return false;
      }
    }
    return true;
  }
  async function fetchImpl(url, opts = {}) {
    const headers = opts.headers || {};
    seen.push({ url, method: opts.method || 'GET', headers });
    if (String(url).endsWith('/auth/v1/user')) {
      const token = String(headers.Authorization || '').replace(/^Bearer\s+/i, '');
      const id = TOKENS.get(token);
      if (!id) return makeResponse({ message: 'invalid' }, false, 401);
      return makeResponse({ id, email: `${id}@example.test` });
    }
    const m = String(url).match(/\/rest\/v1\/([a-z0-9_]+)(\?.*)?$/);
    if (!m) return makeResponse({ message: 'not found' }, false, 404);
    const table = m[1];
    const q = filters(m[2] || '');
    const method = opts.method || 'GET';
    if (headers.apikey !== SERVICE || headers.Authorization !== `Bearer ${SERVICE}`) {
      return makeResponse({ message: 'forbidden' }, false, 403);
    }
    const body = opts.body ? JSON.parse(opts.body) : null;
    const prefer = String(headers.Prefer || '');
    let rows = state[table];
    if (!rows) return makeResponse({ message: 'unknown table' }, false, 404);
    if (method === 'GET') {
      let out = rows.filter(r => matches(r, q));
      const order = q.get('order');
      if (order) {
        const [col, dir] = order.split('.');
        out = [...out].sort((a, b) => String(a[col] || '').localeCompare(String(b[col] || '')) * (dir === 'desc' ? -1 : 1));
      }
      if (q.get('limit')) out = out.slice(0, Number(q.get('limit')));
      return makeResponse(out);
    }
    if (method === 'POST') {
      const row = { ...body };
      if (table === 'aula2_test_sesion' || table === 'aula2_test_intento') row.id = row.id || randomUUID();
      if (table === 'aula2_test_sesion') {
        row.estado = row.estado || 'EN_CURSO';
        row.preguntas_uid = row.preguntas_uid || [];
      }
      if (table === 'aula2_test_intento') row.respondida_en = new Date().toISOString();
      const existing = rows.find(r =>
        (table === 'aula2_test_intento' && r.sesion_id === row.sesion_id && r.pregunta_uid === row.pregunta_uid) ||
        (table === 'aula2_progreso_pregunta' && r.user_id === row.user_id && r.pregunta_uid === row.pregunta_uid) ||
        (table === 'aula2_marcada' && r.user_id === row.user_id && r.pregunta_uid === row.pregunta_uid)
      );
      if (existing) {
        if (prefer.includes('merge-duplicates')) Object.assign(existing, row);
        return makeResponse(prefer.includes('return=representation') ? [existing] : null);
      }
      rows.push(row);
      return makeResponse(prefer.includes('return=representation') ? [row] : null);
    }
    if (method === 'PATCH') {
      const out = [];
      for (const row of rows) {
        if (!matches(row, q)) continue;
        if (table === 'aula2_marcada' && q.get('version') && row.version !== Number(String(q.get('version')).slice(3))) continue;
        Object.assign(row, body);
        out.push(row);
      }
      return makeResponse(prefer.includes('return=representation') ? out : null);
    }
    return makeResponse({ message: 'method' }, false, 405);
  }
  return { fetchImpl, state, seen };
}

function makeReq(jwt) {
  return { headers: { authorization: `Bearer ${jwt}` } };
}

test('autenticación OTP existente: JWT válido + autorización ACTIVA; rechazo de suspendida e inválido', async () => {
  const f = crearFakeFetch();
  const cliente = crearClienteMadre({ url: 'https://project.supabase.co', serviceKey: SERVICE, anonKey: ANON, fetchImpl: f.fetchImpl });
  const p = await cliente.requireActiva('jwt-u1');
  assert.equal(p.userId, U1);
  await assert.rejects(() => cliente.requireActiva('jwt-susp'), e => e.code === 'NO_AUTORIZADO');
  await assert.rejects(() => cliente.requireActiva('jwt-bad'), e => e.code === 'JWT_NO_VALIDO');
  const authCall = f.seen.find(x => x.url.endsWith('/auth/v1/user'));
  assert.equal(authCall.headers.Authorization, 'Bearer jwt-u1');
  assert.equal(authCall.headers.apikey, ANON);
  const restCall = f.seen.find(x => x.url.includes('/rest/v1/'));
  assert.equal(restCall.headers.Authorization, `Bearer ${SERVICE}`);
});

test('MADRE real: F1/F2/F3 comparten progreso por UUID y el servidor calcula resultados', async () => {
  const f = crearFakeFetch();
  const cliente = crearClienteMadre({ url: 'https://project.supabase.co', serviceKey: SERVICE, fetchImpl: f.fetchImpl });
  const madre = await crearMadreReal({ cliente, catalogo: CATALOGO, requireJwt: req => req.headers.authorization.slice(7) });
  const req = makeReq('jwt-u1');

  const sesion1 = await madre.repo.crearSesion({ userId: U1 }, {
    modo: 'tests-por-temas', cantidadSolicitada: 2, preguntasUid: ['A2-0001', 'A2-0002'], temas: [1]
  });
  await madre.repo.guardarIntento({ userId: U1 }, {
    sesionId: sesion1.id, preguntaUid: 'A2-0001', temaId: 1, modo: 'test_tema', respuesta: 'B', resultado: 'ERROR'
  });
  await madre.repo.guardarIntento({ userId: U1 }, {
    sesionId: sesion1.id, preguntaUid: 'A2-0002', temaId: 1, modo: 'test_tema', respuesta: 'A', resultado: 'ACIERTO'
  });
  await madre.repo.finalizarSesion({ userId: U1 }, {
    sesionId: sesion1.id,
    resumen: { total: 2, aciertos: 1, errores: 1, blancos: 0 },
    actualizarProgreso: [
      { preguntaUid: 'A2-0001', ultimoResultado: 'ERROR', aciertosSeguidos: 0 },
      { preguntaUid: 'A2-0002', ultimoResultado: 'ACIERTO', aciertosSeguidos: 1 }
    ]
  });

  const sesion2 = await madre.repo.crearSesion({ userId: U1 }, {
    modo: 'simulacros', cantidadSolicitada: 1, preguntasUid: ['A2-0003'], temas: [2]
  });
  await madre.repo.guardarIntento({ userId: U1 }, {
    sesionId: sesion2.id, preguntaUid: 'A2-0003', temaId: 2, modo: 'simulacro', respuesta: null, resultado: 'BLANCO'
  });
  await madre.repo.finalizarSesion({ userId: U1 }, {
    sesionId: sesion2.id, resumen: { total: 1, aciertos: 0, errores: 0, blancos: 1 },
    actualizarProgreso: [{ preguntaUid: 'A2-0003', ultimoResultado: 'BLANCO', aciertosSeguidos: 0 }]
  });

  const total = await madre.progreso.consultarConjunto(req);
  assert.equal(total.sesiones, 2);
  assert.equal(total.preguntas_distintas, 3);
  assert.equal(total.totales.aciertos, 1);
  assert.equal(total.totales.fallos, 1);
  assert.equal(total.totales.omitidas, 1);
  assert.equal(total.por_modalidad['tests-por-temas'].sesiones, 1);
  assert.equal(total.por_modalidad['simulacros'].sesiones, 1);
  assert.equal(total.errores_pendientes.length, 1);
  assert.equal(total.errores_pendientes[0].questionId, 'A2-0001');
});

test('resultados no dependen del navegador: cuerpo con respuestas falsas no altera el progreso', async () => {
  const f = crearFakeFetch();
  const cliente = crearClienteMadre({ url: 'https://project.supabase.co', serviceKey: SERVICE, fetchImpl: f.fetchImpl });
  const madre = await crearMadreReal({ cliente, catalogo: CATALOGO, requireJwt: req => req.headers.authorization.slice(7) });
  const req = { ...makeReq('jwt-u1'), body: { respuestas: [{ preguntaUid: 'A2-0001', resultado: 'ACIERTO' }] } };
  const s = await madre.repo.crearSesion({ userId: U1 }, { modo: 'tests-aleatorios', cantidadSolicitada: 1, preguntasUid: ['A2-0001'], temas: [1] });
  await madre.repo.guardarIntento({ userId: U1 }, { sesionId: s.id, preguntaUid: 'A2-0001', temaId: 1, modo: 'test_aleatorio', respuesta: null, resultado: 'BLANCO' });
  await madre.repo.finalizarSesion({ userId: U1 }, { sesionId: s.id, resumen: { total: 1, aciertos: 0, errores: 0, blancos: 1 }, actualizarProgreso: [{ preguntaUid: 'A2-0001', ultimoResultado: 'BLANCO', aciertosSeguidos: 0 }] });
  const total = await madre.progreso.consultarConjunto(req);
  assert.equal(total.totales.aciertos, 0);
  assert.equal(total.totales.omitidas, 1);
});

test('marcadas: CAS por versión y aislamiento entre UUID', async () => {
  const f = crearFakeFetch();
  const cliente = crearClienteMadre({ url: 'https://project.supabase.co', serviceKey: SERVICE, fetchImpl: f.fetchImpl });
  const madre = await crearMadreReal({ cliente, catalogo: CATALOGO, requireJwt: req => req.headers.authorization.slice(7) });
  const req1 = makeReq('jwt-u1'), req2 = makeReq('jwt-u2');
  const m1 = await madre.progreso.marcar(req1, { questionId: 'A2-0001', marcada: true, version: 0 });
  assert.equal(m1.version, 1);
  await assert.rejects(() => madre.progreso.marcar(req1, { questionId: 'A2-0001', marcada: false, version: 0 }), e => e.status === 409 || e.code === 409);
  const m2 = await madre.progreso.marcar(req1, { questionId: 'A2-0001', marcada: false, version: 1 });
  assert.equal(m2.version, 2);
  const total2 = await madre.progreso.consultarConjunto(req2);
  assert.equal(total2.preguntas_marcadas.length, 0);
});

test('ningún archivo público contiene claves de servidor', () => {
  const candidatos = [process.env.AULA2_PUBLIC_DIR, 'deploy-public', '../.cloudflare-dist', '../web'].filter(Boolean);
  const root = candidatos.map((c) => path.resolve(c)).find((c) => fs.existsSync(c) && fs.statSync(c).isDirectory());
  assert.ok(root, 'No se encontró directorio público para auditar secretos');
  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      // functions/ y _worker.js son código server-only de Cloudflare Pages, no estáticos públicos.
      if (e.isDirectory() && ['functions', 'node_modules'].includes(e.name)) continue;
      if (e.isDirectory()) walk(p);
      else if (!/^_worker\.js$/i.test(e.name) && /\.(html|js|css|json)$/i.test(e.name)) files.push(p);
    }
  })(root);
  for (const file of files) {
    const txt = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(txt, /sb_secret_|service_role|SERVICE_KEY|sk_live_/i, `secreto en ${file}`);
  }
});
