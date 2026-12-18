import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { crearAdapterAula2Supabase } from '../adapter-aula2-supabase.mjs';

const pgliteModule = process.env.AULA2_PGLITE_MODULE;
if (!pgliteModule) {
  throw new Error('Define AULA2_PGLITE_MODULE con la ruta a @electric-sql/pglite/dist/index.js');
}
const { PGlite } = await import(pathToFileURL(pgliteModule).href);

async function setup() {
  const db = new PGlite();
  await db.waitReady;
  // Esquema REAL confirmado (mínimo necesario para pruebas locales)
  await db.exec(`
    CREATE TABLE auth_users (id uuid primary key); -- stub local de auth.users
    CREATE TABLE aula2_autorizacion (
      user_id uuid primary key,
      estado text not null check (estado in ('ACTIVA','SUSPENDIDA','PENDIENTE')),
      origen text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    CREATE TABLE aula2_progreso_pregunta (
      user_id uuid not null,
      pregunta_uid text not null,
      ultimo_resultado text not null check (ultimo_resultado in ('ACIERTO','ERROR','BLANCO')),
      aciertos_seguidos integer not null default 0 check (aciertos_seguidos >= 0),
      proximo_repaso_at timestamptz,
      updated_at timestamptz not null default now(),
      primary key (user_id, pregunta_uid)
    );
  `);
  // Migración candidata
  const migration = fs.readFileSync(path.resolve('madre-local/sql/010_aula2_madre_compatible_CANDIDATA.sql'), 'utf8');
  // PGlite no soporta auth.uid()/roles/RLS igual que Supabase; ejecutamos DDL principal y
  // omitimos políticas/GRANTs específicos de Supabase para la prueba de lógica.
  // PGlite local no tiene roles/RLS de Supabase: ejecutamos solo el DDL de tablas e índices.
  const ddl = `
    CREATE TABLE IF NOT EXISTS public.aula2_test_sesion (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      modo text NOT NULL CHECK (modo IN ('test_tema','test_aleatorio','simulacro','repaso_errores')),
      modo_correccion text NOT NULL CHECK (modo_correccion IN ('GUIADO','EXAMEN')),
      estado text NOT NULL DEFAULT 'EN_CURSO' CHECK (estado IN ('EN_CURSO','FINALIZADA','ABANDONADA')),
      temas integer[] NOT NULL DEFAULT '{}',
      procedencia text NOT NULL DEFAULT 'AMBAS',
      cantidad_solicitada integer NOT NULL CHECK (cantidad_solicitada > 0),
      preguntas_uid text[] NOT NULL DEFAULT '{}',
      cursor integer NOT NULL DEFAULT 0,
      version integer NOT NULL DEFAULT 1,
      creada_en timestamptz NOT NULL DEFAULT now(),
      actualizada_en timestamptz NOT NULL DEFAULT now(),
      finalizada_en timestamptz,
      abandonada_en timestamptz,
      motivo_abandono text,
      resumen jsonb
    );
    CREATE TABLE IF NOT EXISTS public.aula2_test_intento (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      sesion_id uuid NOT NULL,
      user_id uuid NOT NULL,
      pregunta_uid text NOT NULL,
      tema_id smallint NOT NULL CHECK (tema_id BETWEEN 1 AND 10),
      procedencia text,
      modo text NOT NULL,
      respuesta text,
      resultado text NOT NULL CHECK (resultado IN ('ACIERTO','ERROR','BLANCO')),
      respondida_en timestamptz NOT NULL DEFAULT now(),
      finalizacion_id uuid,
      CONSTRAINT aula2_test_intento_respuesta_valida CHECK (respuesta IS NULL OR respuesta IN ('A','B','C','D'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS aula2_test_intento_sesion_pregunta_uidx ON public.aula2_test_intento(sesion_id, pregunta_uid);
    CREATE TABLE IF NOT EXISTS public.aula2_marcada (
      user_id uuid NOT NULL,
      pregunta_uid text NOT NULL,
      marcada boolean NOT NULL DEFAULT true,
      version integer NOT NULL DEFAULT 1 CHECK (version >= 0),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, pregunta_uid)
    );
  `;
  await db.exec(ddl);

  const wrap = {
    async query(sql, params = []) { return (await db.query(sql, params)).rows; },
    async one(sql, params = []) { return (await db.query(sql, params)).rows[0] || null; },
    async tx(fn) {
      return db.transaction(async (tx) => fn({
        async query(sql, params = []) { return (await tx.query(sql, params)).rows; },
        async one(sql, params = []) { return (await tx.query(sql, params)).rows[0] || null; },
      }));
    }
  };
  return { db, wrap };
}

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U_NO = '33333333-3333-4333-8333-333333333333';

async function seed(db) {
  await db.exec(`INSERT INTO auth_users(id) VALUES ('${U1}'),('${U2}'),('${U_NO}')`);
  await db.exec(`INSERT INTO aula2_autorizacion(user_id, estado, origen) VALUES ('${U1}','ACTIVA','test'),('${U2}','ACTIVA','test'),('${U_NO}','PENDIENTE','test')`);
}

test('seguridad: rechaza usuario no autorizado y acepta UUID activa', async () => {
  const { db, wrap } = await setup();
  await seed(db);
  const api = crearAdapterAula2Supabase(wrap);
  await assert.rejects(() => api.requireActiva(U_NO), (e) => e.code === 'NO_AUTORIZADO');
  await assert.rejects(() => api.requireActiva('not-a-uuid'), (e) => e.code === 'USER_ID_INVALIDO');
  await assert.doesNotReject(() => api.requireActiva(U1));
});

test('seguridad: aislamiento entre usuarios (progreso y sesiones)', async () => {
  const { db, wrap } = await setup();
  await seed(db);
  const api = crearAdapterAula2Supabase(wrap);
  await api.upsertProgreso(U1, { preguntaUid: 'A2-0001', ultimoResultado: 'ERROR', aciertosSeguidos: 0 });
  await api.upsertProgreso(U2, { preguntaUid: 'A2-9999', ultimoResultado: 'ACIERTO', aciertosSeguidos: 1 });
  const p1 = await api.listarProgreso(U1);
  const p2 = await api.listarProgreso(U2);
  assert.deepEqual(p1.map(x => x.pregunta_uid), ['A2-0001']);
  assert.deepEqual(p2.map(x => x.pregunta_uid), ['A2-9999']);
});

test('conjunta F1/F2/F3/F4: sesión, intentos append-only, finalización idempotente, errores pendientes/superados', async () => {
  const { db, wrap } = await setup();
  await seed(db);
  const api = crearAdapterAula2Supabase(wrap);

  // F1/F2/F3 crean sesión (misma estructura de contrato)
  const sesion = await api.crearSesion(U1, { modo: 'test_tema', modoCorreccion: 'GUIADO', procedencia: 'AMBAS', cantidadSolicitada: 2, preguntasUid: ['A2-0001', 'A2-0002'], temas: [1] });
  assert.equal(sesion.estado, 'EN_CURSO');

  // Intentos (corrección calculada en servidor antes de llamar al adapter)
  await api.registrarIntento(U1, { sesionId: sesion.id, preguntaUid: 'A2-0001', temaId: 1, procedencia: 'EXAMEN_OFICIAL', modo: 'test_tema', respuesta: 'B', resultado: 'ERROR' });
  await api.registrarIntento(U1, { sesionId: sesion.id, preguntaUid: 'A2-0002', temaId: 1, procedencia: 'EXAMEN_OFICIAL', modo: 'test_tema', respuesta: 'A', resultado: 'ACIERTO' });
  // Idempotencia de intento (misma pregunta/sesión)
  await api.registrarIntento(U1, { sesionId: sesion.id, preguntaUid: 'A2-0001', temaId: 1, procedencia: 'EXAMEN_OFICIAL', modo: 'test_tema', respuesta: 'C', resultado: 'ERROR' });
  const intentos = (await db.query(`SELECT pregunta_uid, respuesta FROM aula2_test_intento WHERE sesion_id=$1 ORDER BY pregunta_uid`, [sesion.id])).rows;
  assert.equal(intentos.length, 2);
  assert.equal(intentos.find(x=>x.pregunta_uid==='A2-0001').respuesta, 'B'); // no sobrescribe

  // Finalización (server-side) actualiza progreso real y es idempotente
  const fin1 = await api.finalizarSesion(U1, { sesionId: sesion.id, resumen: { total: 2, aciertos: 1, errores: 1, blancas: 0 }, actualizarProgreso: [
    { preguntaUid: 'A2-0001', ultimoResultado: 'ERROR', aciertosSeguidos: 0 },
    { preguntaUid: 'A2-0002', ultimoResultado: 'ACIERTO', aciertosSeguidos: 1 },
  ]});
  assert.equal(fin1.idempotente, false);
  const fin2 = await api.finalizarSesion(U1, { sesionId: sesion.id, resumen: { total: 2, aciertos: 1, errores: 1, blancas: 0 }, actualizarProgreso: [
    { preguntaUid: 'A2-0001', ultimoResultado: 'ERROR', aciertosSeguidos: 0 },
    { preguntaUid: 'A2-0002', ultimoResultado: 'ACIERTO', aciertosSeguidos: 1 },
  ]});
  assert.equal(fin2.idempotente, true);

  // F4: errores pendientes = último resultado ERROR/BLANCO
  const pendientes = await api.obtenerErroresPendientes(U1);
  assert.deepEqual(pendientes.map(p=>p.pregunta_uid), ['A2-0001']);

  // Superado: acierta después
  await api.upsertProgreso(U1, { preguntaUid: 'A2-0001', ultimoResultado: 'ACIERTO', aciertosSeguidos: 1 });
  const pendientes2 = await api.obtenerErroresPendientes(U1);
  assert.deepEqual(pendientes2, []);

  // Historial se conserva (intentos siguen ahí)
  const totalIntentos = (await db.query(`SELECT count(*)::int as n FROM aula2_test_intento WHERE user_id=$1`, [U1])).rows[0].n;
  assert.equal(totalIntentos, 2);
});

test('marcadas: CAS por version y aislamiento', async () => {
  const { db, wrap } = await setup();
  await seed(db);
  const api = crearAdapterAula2Supabase(wrap);
  const m1 = await api.marcarPregunta(U1, { preguntaUid: 'A2-0001', marcada: true, versionEsperada: 0 });
  assert.equal(m1.version, 1);
  await assert.rejects(() => api.marcarPregunta(U1, { preguntaUid: 'A2-0001', marcada: false, versionEsperada: 0 }), (e) => e.code === 'CONFLICTO_MARCADA');
  const m2 = await api.marcarPregunta(U1, { preguntaUid: 'A2-0001', marcada: false, versionEsperada: 1 });
  assert.equal(m2.version, 2);
  // U2 no ve marcada de U1
  const mU2 = (await db.query(`SELECT * FROM aula2_marcada WHERE user_id=$1`, [U2])).rows;
  assert.equal(mU2.length, 0);
});

test('nueva sesión abandona la anterior en curso (sin borrar historial)', async () => {
  const { db, wrap } = await setup();
  await seed(db);
  const api = crearAdapterAula2Supabase(wrap);
  const s1 = await api.crearSesion(U1, { modo: 'test_tema', modoCorreccion: 'GUIADO', procedencia: 'AMBAS', cantidadSolicitada: 10, preguntasUid: ['A2-0001'], temas: [1] });
  const s2 = await api.crearSesion(U1, { modo: 'simulacro', modoCorreccion: 'EXAMEN', procedencia: 'AMBAS', cantidadSolicitada: 10, preguntasUid: ['A2-0002'], temas: [1] });
  const rows = (await db.query(`SELECT id, estado FROM aula2_test_sesion WHERE user_id=$1 ORDER BY creada_en asc`, [U1])).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].estado, 'ABANDONADA');
  assert.equal(rows[1].estado, 'EN_CURSO');
  assert.equal(rows[1].id, s2.id);
});
