-- AULA 2 / MADRE — MIGRACIÓN SQL CANDIDATA (NO EJECUTAR EN PRODUCCIÓN SIN REVISIÓN HUMANA)
-- Fecha: 2026-12-17
-- Objetivo: ampliar el esquema REAL confirmado de Supabase (proyecto jtyjdrrxmuppulbekfai)
-- sin sustituir autenticación OTP, administración, compras ni autorizaciones existentes.
--
-- ESQUEMA REAL CONFIRMADO (no tocar):
--   - aula2_administrador
--   - aula2_autorizacion (user_id uuid PK -> identidad canónica auth.users.id, estado ACTIVA/SUSPENDIDA/PENDIENTE, origen, created_at, updated_at) RLS ON
--   - aula2_progreso_pregunta (user_id uuid, pregunta_uid text, ultimo_resultado ACIERTO/ERROR/BLANCO,
--       aciertos_seguidos int >=0, proximo_repaso_at, updated_at, PK compuesta user_id+pregunta_uid) RLS ON
--   - aula2_solicitud_acceso
--   RLS activada en las 4. Funciones existentes a conservar:
--     aula2_anadir_administrador, aula2_es_administrador, aula2_solicitar_acceso,
--     aula2_listar_solicitudes, aula2_resolver_solicitud
--
-- HUECO DE SEGURIDAD DETECTADO (reportado por usuario): las políticas actuales de progreso
-- permiten SELECT/INSERT/UPDATE al propietario mediante auth.uid() = user_id, pero NO
-- comprueban expresamente autorización ACTIVA. Esta migración propone políticas de
-- reemplazo/alternativa para las TABLAS NUEVAS que sí lo exigen. La corrección de las
-- políticas existentes de aula2_progreso_pregunta debe revisarse aparte (ver sección 6).
--
-- REGLA: NO ejecutar automáticamente. Revisar en entorno seguro/QA antes de producción.

BEGIN;

-- 0) Comprobaciones previas (ejecutar manualmente antes de aplicar)
-- SELECT table_schema, table_name FROM information_schema.tables
-- WHERE table_name IN ('aula2_test_sesion','aula2_test_intento','aula2_marcada','aula2_autorizacion','aula2_progreso_pregunta')
-- ORDER BY 1,2;
-- SELECT routine_schema, routine_name FROM information_schema.routines
-- WHERE routine_name LIKE 'aula2_%' ORDER BY 1,2;

-- 1) Helper: autorización activa (SECURITY DEFINER, solo lectura)
--    Se usa en RLS de tablas nuevas. No modifica tablas existentes.
CREATE OR REPLACE FUNCTION public.aula2_tiene_autorizacion_activa(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.aula2_autorizacion a
    WHERE a.user_id = p_user_id
      AND a.estado = 'ACTIVA'
  );
$$;

REVOKE ALL ON FUNCTION public.aula2_tiene_autorizacion_activa(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aula2_tiene_autorizacion_activa(uuid) TO authenticated;

-- 2) Sesiones de test (reanudación + una en curso por usuario)
CREATE TABLE IF NOT EXISTS public.aula2_test_sesion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  modo text NOT NULL CHECK (modo IN ('test_tema','test_aleatorio','simulacro','repaso_errores')),
  modo_correccion text NOT NULL CHECK (modo_correccion IN ('GUIADO','EXAMEN')),
  estado text NOT NULL DEFAULT 'EN_CURSO' CHECK (estado IN ('EN_CURSO','FINALIZADA','ABANDONADA')),
  temas integer[] NOT NULL DEFAULT '{}',
  procedencia text NOT NULL DEFAULT 'AMBAS' CHECK (procedencia IN ('EXAMEN_OFICIAL','CREACION_PROPIA','AMBAS')),
  cantidad_solicitada integer NOT NULL CHECK (cantidad_solicitada > 0),
  preguntas_uid text[] NOT NULL DEFAULT '{}', -- solo IDs; nunca claves
  cursor integer NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1,
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  finalizada_en timestamptz,
  abandonada_en timestamptz,
  motivo_abandono text,
  resumen jsonb -- resumen agregado calculado en servidor al finalizar; sin claves
);

CREATE INDEX IF NOT EXISTS aula2_test_sesion_user_estado_idx
  ON public.aula2_test_sesion(user_id, estado, actualizada_en DESC);
CREATE INDEX IF NOT EXISTS aula2_test_sesion_user_creada_idx
  ON public.aula2_test_sesion(user_id, creada_en DESC);

-- Una sola sesión EN_CURSO por usuario (evita dobles sesiones).
CREATE UNIQUE INDEX IF NOT EXISTS aula2_test_sesion_una_en_curso_idx
  ON public.aula2_test_sesion(user_id)
  WHERE estado = 'EN_CURSO';

-- 3) Intentos / respuestas (historial append-only)
CREATE TABLE IF NOT EXISTS public.aula2_test_intento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sesion_id uuid NOT NULL REFERENCES public.aula2_test_sesion(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pregunta_uid text NOT NULL,
  tema_id smallint NOT NULL CHECK (tema_id BETWEEN 1 AND 10),
  procedencia text CHECK (procedencia IN ('EXAMEN_OFICIAL','CREACION_PROPIA')),
  modo text NOT NULL,
  respuesta text, -- 'A'|'B'|'C'|'D'|NULL (blanco)
  resultado text NOT NULL CHECK (resultado IN ('ACIERTO','ERROR','BLANCO')),
  respondida_en timestamptz NOT NULL DEFAULT now(),
  finalizacion_id uuid, -- idempotencia de finalización
  CONSTRAINT aula2_test_intento_respuesta_valida
    CHECK (respuesta IS NULL OR respuesta IN ('A','B','C','D'))
);

CREATE INDEX IF NOT EXISTS aula2_test_intento_user_pregunta_idx
  ON public.aula2_test_intento(user_id, pregunta_uid, respondida_en DESC);
CREATE INDEX IF NOT EXISTS aula2_test_intento_sesion_idx
  ON public.aula2_test_intento(sesion_id, respondida_en ASC);
CREATE INDEX IF NOT EXISTS aula2_test_intento_user_tema_idx
  ON public.aula2_test_intento(user_id, tema_id, respondida_en DESC);

-- Idempotencia: misma pregunta dentro de la misma sesión no se duplica por reintento de red.
CREATE UNIQUE INDEX IF NOT EXISTS aula2_test_intento_sesion_pregunta_uidx
  ON public.aula2_test_intento(sesion_id, pregunta_uid);

-- 4) Marcadas (CAS por version)
CREATE TABLE IF NOT EXISTS public.aula2_marcada (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pregunta_uid text NOT NULL,
  marcada boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, pregunta_uid)
);

CREATE INDEX IF NOT EXISTS aula2_marcada_user_updated_idx
  ON public.aula2_marcada(user_id, updated_at DESC);

-- 5) RLS
ALTER TABLE public.aula2_test_sesion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aula2_test_intento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aula2_marcada ENABLE ROW LEVEL SECURITY;

-- Limpieza idempotente de políticas candidatas (solo nombres de esta migración)
DROP POLICY IF EXISTS aula2_sesion_select_own_active ON public.aula2_test_sesion;
DROP POLICY IF EXISTS aula2_sesion_insert_own_active ON public.aula2_test_sesion;
DROP POLICY IF EXISTS aula2_sesion_update_own_active ON public.aula2_test_sesion;
DROP POLICY IF EXISTS aula2_intento_select_own_active ON public.aula2_test_intento;
DROP POLICY IF EXISTS aula2_intento_insert_own_active ON public.aula2_test_intento;
DROP POLICY IF EXISTS aula2_marcada_select_own_active ON public.aula2_marcada;
DROP POLICY IF EXISTS aula2_marcada_insert_own_active ON public.aula2_marcada;
DROP POLICY IF EXISTS aula2_marcada_update_own_active ON public.aula2_marcada;

-- Sesiones: solo propietario con autorización ACTIVA
CREATE POLICY aula2_sesion_select_own_active ON public.aula2_test_sesion
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

CREATE POLICY aula2_sesion_insert_own_active ON public.aula2_test_sesion
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

CREATE POLICY aula2_sesion_update_own_active ON public.aula2_test_sesion
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()))
  WITH CHECK (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

-- Intentos: append-only para cliente autenticado autorizado (no UPDATE/DELETE por política)
CREATE POLICY aula2_intento_select_own_active ON public.aula2_test_intento
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

CREATE POLICY aula2_intento_insert_own_active ON public.aula2_test_intento
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

-- Marcadas: propietario con autorización ACTIVA
CREATE POLICY aula2_marcada_select_own_active ON public.aula2_marcada
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

CREATE POLICY aula2_marcada_insert_own_active ON public.aula2_marcada
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

CREATE POLICY aula2_marcada_update_own_active ON public.aula2_marcada
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()))
  WITH CHECK (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

-- 6) NOTA IMPORTANTE (acción manual separada, revisar antes)
-- Las tablas existentes aula2_progreso_pregunta / aula2_autorizacion / aula2_solicitud_acceso
-- ya tienen RLS pero se ha detectado que progreso puede no comprobar autorización ACTIVA.
-- CANDIDATO de refuerzo (NO incluido como DROP automático para no romper políticas existentes):
--   - Revisar políticas actuales con:
--       SELECT schemaname, tablename, policyname, cmd, qual, with_check
--       FROM pg_policies WHERE tablename LIKE 'aula2_%' ORDER BY tablename, policyname;
--   - Si se confirma el hueco, sustituir políticas de aula2_progreso_pregunta por unas que
--     exijan auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()).
--   - Hacerlo en transacción y con prueba de no-regresión.

-- 7) Sin grants de escritura extra para anon. authenticated solo vía RLS.
REVOKE ALL ON public.aula2_test_sesion FROM anon;
REVOKE ALL ON public.aula2_test_intento FROM anon;
REVOKE ALL ON public.aula2_marcada FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.aula2_test_sesion TO authenticated;
GRANT SELECT, INSERT ON public.aula2_test_intento TO authenticated; -- sin UPDATE/DELETE
GRANT SELECT, INSERT, UPDATE ON public.aula2_marcada TO authenticated;

COMMIT;

-- ROLLBACK / REVERSIÓN (manual, solo si se ha aplicado y se decide revertir)
-- BEGIN;
-- DROP TABLE IF EXISTS public.aula2_test_intento;
-- DROP TABLE IF EXISTS public.aula2_test_sesion;
-- DROP TABLE IF EXISTS public.aula2_marcada;
-- DROP FUNCTION IF EXISTS public.aula2_tiene_autorizacion_activa(uuid);
-- COMMIT;
-- (No revierte datos ya existentes en aula2_progreso_pregunta/autorizacion/solicitud_acceso/administrador)
