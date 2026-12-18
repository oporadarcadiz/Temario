import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const pgliteModule = process.env.AULA2_PGLITE_MODULE;
if (!pgliteModule) throw new Error('Define AULA2_PGLITE_MODULE con la ruta a @electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(pgliteModule).href);

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U_SUSP = '33333333-3333-4333-8333-333333333333';

const SQL_PATH = path.resolve('madre-local/sql/010_revision_seguridad_CORREGIDA.sql');

async function setup() {
  const db = new PGlite();
  await db.waitReady;
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE TABLE public.aula2_administrador (user_id uuid PRIMARY KEY);
    CREATE TABLE public.aula2_solicitud_acceso (id uuid PRIMARY KEY, user_id uuid);
    CREATE TABLE public.aula2_autorizacion (
      user_id uuid PRIMARY KEY,
      estado text NOT NULL CHECK (estado IN ('ACTIVA','SUSPENDIDA','PENDIENTE')),
      origen text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.aula2_progreso_pregunta (
      user_id uuid NOT NULL,
      pregunta_uid text NOT NULL,
      ultimo_resultado text NOT NULL CHECK (ultimo_resultado IN ('ACIERTO','ERROR','BLANCO')),
      aciertos_seguidos integer NOT NULL DEFAULT 0 CHECK (aciertos_seguidos >= 0),
      proximo_repaso_at timestamptz,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, pregunta_uid)
    );
    ALTER TABLE public.aula2_autorizacion ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.aula2_progreso_pregunta ENABLE ROW LEVEL SECURITY;
    CREATE POLICY autorizacion_select_own ON public.aula2_autorizacion
      FOR SELECT TO authenticated USING (auth.uid() = user_id);
    -- Nombres DISTINTOS a los supuestos en el SQL entregado: prueba de robustez C3.
    CREATE POLICY politica_vieja_select ON public.aula2_progreso_pregunta
      FOR SELECT TO authenticated USING (auth.uid() = user_id);
    CREATE POLICY politica_vieja_insert ON public.aula2_progreso_pregunta
      FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
    CREATE POLICY politica_vieja_update ON public.aula2_progreso_pregunta
      FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    GRANT SELECT, INSERT, UPDATE ON public.aula2_progreso_pregunta TO authenticated;
    INSERT INTO auth.users(id,email) VALUES
      ('${U1}','u1@example.test'),('${U2}','u2@example.test'),('${U_SUSP}','s@example.test');
    INSERT INTO public.aula2_autorizacion(user_id,estado,origen) VALUES
      ('${U1}','ACTIVA','qa'),('${U2}','ACTIVA','qa'),('${U_SUSP}','SUSPENDIDA','qa');
    INSERT INTO public.aula2_progreso_pregunta(user_id,pregunta_uid,ultimo_resultado,aciertos_seguidos) VALUES
      ('${U1}','A2-0001','ERROR',0),('${U2}','A2-0002','ACIERTO',3);
  `);
  return db;
}

test('la migración corregida se ejecuta completa (DDL + RLS + GRANTs) sobre esquema real simulado', async () => {
  const db = await setup();
  const sql = fs.readFileSync(SQL_PATH, 'utf8');
  await db.exec(sql);
  const t = await db.query(`SELECT table_name FROM information_schema.tables
    WHERE table_schema='public' AND table_name LIKE 'aula2_%' ORDER BY table_name`);
  const names = t.rows.map(r => r.table_name);
  for (const n of ['aula2_autorizacion','aula2_progreso_pregunta','aula2_test_sesion','aula2_test_intento','aula2_marcada','aula2_migracion_politicas_backup']) {
    assert.ok(names.includes(n), `falta tabla ${n}`);
  }
});

test('respaldo de políticas: se capturaron las 3 políticas con nombres desconocidos', async () => {
  const db = await setup();
  await db.exec(fs.readFileSync(SQL_PATH, 'utf8'));
  const r = await db.query(`SELECT policyname FROM public.aula2_migracion_politicas_backup ORDER BY policyname`);
  assert.deepEqual(r.rows.map(x => x.policyname), ['politica_vieja_insert','politica_vieja_select','politica_vieja_update']);
});

test('políticas de progreso: solo SELECT con ACTIVA; sin INSERT/UPDATE para authenticated', async () => {
  const db = await setup();
  await db.exec(fs.readFileSync(SQL_PATH, 'utf8'));
  const r = await db.query(`SELECT policyname, cmd, roles, qual FROM pg_policies
    WHERE schemaname='public' AND tablename='aula2_progreso_pregunta' ORDER BY policyname`);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].policyname, 'aula2_progreso_select_own_active');
  assert.equal(r.rows[0].cmd, 'SELECT');
  assert.match(r.rows[0].qual, /auth\.uid\(\) = user_id/);
  assert.match(r.rows[0].qual, /aula2_tiene_autorizacion_activa/);
});

test('helper SECURITY DEFINER no revela autorización de otros usuarios', async () => {
  const db = await setup();
  await db.exec(fs.readFileSync(SQL_PATH, 'utf8'));
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${U1}',false);`);
  const own = await db.query(`SELECT public.aula2_tiene_autorizacion_activa('${U1}'::uuid) AS v`);
  const other = await db.query(`SELECT public.aula2_tiene_autorizacion_activa('${U2}'::uuid) AS v`);
  assert.equal(own.rows[0].v, true);
  assert.equal(other.rows[0].v, false);
  await db.exec(`RESET ROLE`);
});

test('RLS real: usuario ACTIVO lee solo lo suyo; SUSPENDIDA no lee; INSERT solo service_role', async () => {
  const db = await setup();
  await db.exec(fs.readFileSync(SQL_PATH, 'utf8'));

  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${U1}',false);`);
  const own = await db.query(`SELECT pregunta_uid FROM public.aula2_progreso_pregunta ORDER BY pregunta_uid`);
  assert.deepEqual(own.rows.map(x => x.pregunta_uid), ['A2-0001']);
  await assert.rejects(
    () => db.query(`INSERT INTO public.aula2_progreso_pregunta(user_id,pregunta_uid,ultimo_resultado) VALUES ('${U1}','A2-0009','ACIERTO')`),
    /permission denied|insufficient_privilege/i
  );
  await assert.rejects(
    () => db.query(`INSERT INTO public.aula2_test_sesion(user_id,modo,modo_correccion,cantidad_solicitada) VALUES ('${U1}','test_tema','GUIADO',1)`),
    /permission denied|insufficient_privilege/i
  );
  await assert.rejects(
    () => db.query(`SELECT 1 FROM public.aula2_test_intento`),
    /permission denied|insufficient_privilege/i
  );
  await db.exec(`RESET ROLE`);

  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${U_SUSP}',false);`);
  const susp = await db.query(`SELECT pregunta_uid FROM public.aula2_progreso_pregunta`);
  assert.equal(susp.rows.length, 0);
  await db.exec(`RESET ROLE`);

  await db.exec(`SET ROLE service_role;`);
  await db.query(`INSERT INTO public.aula2_progreso_pregunta(user_id,pregunta_uid,ultimo_resultado) VALUES ('${U1}','A2-0009','ACIERTO')`);
  const ses = await db.query(`INSERT INTO public.aula2_test_sesion(user_id,modo,modo_correccion,cantidad_solicitada)
    VALUES ('${U1}','test_tema','GUIADO',1) RETURNING id`);
  assert.equal(ses.rows.length, 1);
  await db.exec(`RESET ROLE`);
});

test('banco privado: sin políticas para el navegador y solo service_role puede leerlo', async () => {
  const db = await setup();
  await db.exec(fs.readFileSync(SQL_PATH, 'utf8'));
  await db.query(`INSERT INTO public.aula2_banco_preguntas
    (id, ref, tema, tema_id, organismo, pregunta, a, b, c, d, correcta, origen)
    VALUES ('A2-PRUEBA', '1', 'Tema 1', 1, 'Prueba', 'Pregunta', 'A', 'B', 'C', 'D', 'A', 'EXAMEN OFICIAL')`);

  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${U1}',false);`);
  await assert.rejects(
    () => db.query(`SELECT * FROM public.aula2_banco_preguntas`),
    /permission denied|insufficient_privilege/i
  );
  await db.exec(`RESET ROLE`);

  await db.exec(`SET ROLE service_role;`);
  const lectura = await db.query(`SELECT id, correcta FROM public.aula2_banco_preguntas`);
  assert.equal(lectura.rows.length, 1);
  assert.equal(lectura.rows[0].correcta, 'A');
  await db.exec(`RESET ROLE`);

  const politicas = await db.query(`SELECT count(*)::int AS n FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'aula2_banco_preguntas'`);
  assert.equal(politicas.rows[0].n, 0);
  const grants = await db.query(`SELECT grantee FROM information_schema.role_table_grants
    WHERE table_schema = 'public' AND table_name = 'aula2_banco_preguntas'
      AND grantee IN ('anon', 'authenticated')`);
  assert.equal(grants.rows.length, 0);
});

test('migración es reejecutable (idempotente)', async () => {
  const db = await setup();
  const sql = fs.readFileSync(SQL_PATH, 'utf8');
  await db.exec(sql);
  await assert.doesNotReject(() => db.exec(sql));
});
