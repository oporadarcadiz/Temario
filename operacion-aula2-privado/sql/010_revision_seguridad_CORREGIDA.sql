-- AULA 2 / MADRE — MIGRACIÓN DE SEGURIDAD CORREGIDA Y VALIDADA LOCALMENTE
-- Fecha: 2026-12-17
-- Origen: paquete MADRE_revision_seguridad.zip / 010_revision_NO_APLICAR.sql
-- Estado: CANDIDATA. Aplicar SOLO tras verificaciones de esquema y con backup.
--
-- Correcciones aplicadas al SQL entregado por ChatGPT:
--  C1. Helper de autorización: SECURITY DEFINER + guarda `p_user_id = auth.uid()`.
--      La versión entregada usaba SECURITY INVOKER; dependía de que RLS de
--      aula2_autorizacion permitiera SELECT al propio usuario. Con DEFINER +
--      guarda, el helper no puede consultar el estado de OTROS usuarios y
--      funciona aunque la política de autorización sea restrictiva.
--  C2. search_path explícito y funciones totalmente cualificadas.
--  C3. Las políticas existentes de aula2_progreso_pregunta NO se suponen por
--      nombre: se respaldan en una tabla de auditoría y se eliminan por cmd
--      desde pg_policies. Evita fallos por nombres distintos en producción.
--  C4. Se conserva una única política de SELECT para el propietario con
--      autorización ACTIVA; NO se recrean políticas de INSERT/UPDATE para
--      authenticated: la escritura académica queda exclusivamente en servidor.
--  C5. GRANTs explícitos por rol: authenticated solo SELECT; service_role
--      mantiene INSERT/UPDATE; anon/PUBLIC sin acceso.
--  C6. ADD CONSTRAINT envuelto en DO ... IF NOT EXISTS para reejecución segura.
--  C7. Backup de políticas antes de tocarlas (reversión documentada).
--
-- NO modifica autenticación OTP, administración, compras ni autorizaciones existentes.
-- NO toca las 1.150 preguntas ni las 175 explicaciones.

BEGIN;

-- 0) Verificaciones previas (ejecutar en Supabase ANTES de esta migración;
--    están en madre-local/OPERACIONES_SUPABASE_EXACTAS.md, sección A):
--    - tablas reales y ausencia de equivalentes en otros esquemas;
--    - columnas UUID y estados;
--    - cinco funciones existentes;
--    - políticas actuales de aula2_progreso_pregunta.

-- 1) Respaldo de políticas existentes de aula2_progreso_pregunta (C7)
CREATE TABLE IF NOT EXISTS public.aula2_migracion_politicas_backup (
  id bigserial PRIMARY KEY,
  migracion text NOT NULL DEFAULT '010_revision_seguridad_20261217',
  captured_at timestamptz NOT NULL DEFAULT now(),
  schemaname name NOT NULL,
  tablename name NOT NULL,
  policyname name NOT NULL,
  roles name[] NOT NULL,
  cmd text NOT NULL,
  qual text,
  with_check text
);

INSERT INTO public.aula2_migracion_politicas_backup
  (schemaname, tablename, policyname, roles, cmd, qual, with_check)
SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'aula2_progreso_pregunta'
  AND NOT EXISTS (
    SELECT 1 FROM public.aula2_migracion_politicas_backup b
    WHERE b.migracion = '010_revision_seguridad_20261217'
      AND b.policyname = pg_policies.policyname
  );

-- 2) Helper de autorización activa (C1, C2)
CREATE OR REPLACE FUNCTION public.aula2_tiene_autorizacion_activa(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.aula2_autorizacion a
    WHERE a.user_id = p_user_id
      AND p_user_id = auth.uid()      -- el helper solo informa sobre el propio usuario
      AND a.estado = 'ACTIVA'
  );
$$;

REVOKE ALL ON FUNCTION public.aula2_tiene_autorizacion_activa(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aula2_tiene_autorizacion_activa(uuid) TO authenticated, service_role;

-- 3) Sesiones de test (reanudación; una EN_CURSO por usuario)
CREATE TABLE IF NOT EXISTS public.aula2_test_sesion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  modo text NOT NULL CHECK (modo IN ('test_tema','test_aleatorio','simulacro','repaso_errores')),
  modo_correccion text NOT NULL CHECK (modo_correccion IN ('GUIADO','EXAMEN')),
  estado text NOT NULL DEFAULT 'EN_CURSO' CHECK (estado IN ('EN_CURSO','FINALIZADA','ABANDONADA')),
  temas integer[] NOT NULL DEFAULT '{}',
  procedencia text NOT NULL DEFAULT 'AMBAS' CHECK (procedencia IN ('EXAMEN_OFICIAL','CREACION_PROPIA','AMBAS')),
  cantidad_solicitada integer NOT NULL CHECK (cantidad_solicitada > 0),
  preguntas_uid text[] NOT NULL DEFAULT '{}', -- solo IDs, nunca claves
  cursor integer NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1,
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  finalizada_en timestamptz,
  abandonada_en timestamptz,
  motivo_abandono text,
  resumen jsonb, -- agregado calculado en servidor, sin claves
  expira_en timestamptz, -- cronómetro de servidor para simulacros (F3)
  borrador jsonb NOT NULL DEFAULT '{}'::jsonb -- respuestas del navegador, sin claves
);

-- 3b) Instalaciones previas: añadir columnas de reanudación y cronómetro (idempotente).
ALTER TABLE public.aula2_test_sesion
  ADD COLUMN IF NOT EXISTS expira_en timestamptz,
  ADD COLUMN IF NOT EXISTS borrador jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS aula2_test_sesion_user_estado_idx
  ON public.aula2_test_sesion(user_id, estado, actualizada_en DESC);
CREATE INDEX IF NOT EXISTS aula2_test_sesion_user_creada_idx
  ON public.aula2_test_sesion(user_id, creada_en DESC);
CREATE UNIQUE INDEX IF NOT EXISTS aula2_test_sesion_una_en_curso_idx
  ON public.aula2_test_sesion(user_id) WHERE estado = 'EN_CURSO';

-- 4) Intentos / respuestas (historial append-only; sin claves)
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
  finalizacion_id uuid,
  CONSTRAINT aula2_test_intento_respuesta_valida
    CHECK (respuesta IS NULL OR respuesta IN ('A','B','C','D'))
);

CREATE INDEX IF NOT EXISTS aula2_test_intento_user_pregunta_idx
  ON public.aula2_test_intento(user_id, pregunta_uid, respondida_en DESC);
CREATE INDEX IF NOT EXISTS aula2_test_intento_sesion_idx
  ON public.aula2_test_intento(sesion_id, respondida_en ASC);
CREATE INDEX IF NOT EXISTS aula2_test_intento_user_tema_idx
  ON public.aula2_test_intento(user_id, tema_id, respondida_en DESC);
CREATE UNIQUE INDEX IF NOT EXISTS aula2_test_intento_sesion_pregunta_uidx
  ON public.aula2_test_intento(sesion_id, pregunta_uid);

-- 5) Marcadas (CAS por version)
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

-- 6) Integridad de propietario (C6, idempotente)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aula2_sesion_owner_unique') THEN
    ALTER TABLE public.aula2_test_sesion
      ADD CONSTRAINT aula2_sesion_owner_unique UNIQUE (id, user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aula2_intento_owner_fk') THEN
    ALTER TABLE public.aula2_test_intento
      ADD CONSTRAINT aula2_intento_owner_fk
      FOREIGN KEY (sesion_id, user_id) REFERENCES public.aula2_test_sesion(id, user_id);
  END IF;
END $$;

-- 7) RLS de tablas nuevas
ALTER TABLE public.aula2_test_sesion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aula2_test_intento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aula2_marcada ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aula2_migracion_politicas_backup ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS aula2_sesion_select_own_active ON public.aula2_test_sesion;
DROP POLICY IF EXISTS aula2_intento_select_own_active ON public.aula2_test_intento;
DROP POLICY IF EXISTS aula2_marcada_select_own_active ON public.aula2_marcada;

CREATE POLICY aula2_sesion_select_own_active ON public.aula2_test_sesion
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));
CREATE POLICY aula2_intento_select_own_active ON public.aula2_test_intento
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));
CREATE POLICY aula2_marcada_select_own_active ON public.aula2_marcada
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));

-- 8) Solo lectura para el navegador; escritura académica exclusiva del servidor (C4, C5)
REVOKE ALL ON public.aula2_test_sesion, public.aula2_test_intento,
              public.aula2_marcada, public.aula2_migracion_politicas_backup
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.aula2_test_sesion, public.aula2_marcada TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.aula2_test_sesion, public.aula2_marcada TO service_role;
GRANT SELECT, INSERT ON public.aula2_test_intento TO service_role;

-- 9) Refuerzo de la tabla real aula2_progreso_pregunta (C3, C4, C5)
DO $$
DECLARE
  r record;
BEGIN
  -- Eliminar TODAS las políticas de anon/authenticated/public sobre progreso,
  -- con independencia de su nombre (las definiciones quedaron respaldadas en el paso 1).
  FOR r IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'aula2_progreso_pregunta'
      AND (
        'anon' = ANY(roles) OR 'authenticated' = ANY(roles) OR 'public' = ANY(roles)
      )
  LOOP
    EXECUTE format('DROP POLICY %I ON public.aula2_progreso_pregunta', r.policyname);
  END LOOP;

  CREATE POLICY aula2_progreso_select_own_active ON public.aula2_progreso_pregunta
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id AND public.aula2_tiene_autorizacion_activa(auth.uid()));
END $$;

REVOKE ALL ON public.aula2_progreso_pregunta FROM anon, PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.aula2_progreso_pregunta FROM authenticated;
GRANT SELECT ON public.aula2_progreso_pregunta TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula2_progreso_pregunta TO service_role;

-- 8) Banco privado definitivo de 1.150 preguntas: solo service_role.
--    El navegador NUNCA puede leer esta tabla (RLS sin políticas para
--    anon/authenticated). La semilla se aplica aparte con la migración privada.
CREATE TABLE IF NOT EXISTS public.aula2_banco_preguntas (
  id text PRIMARY KEY,
  ref text NOT NULL,
  tema text NOT NULL,
  tema_id integer NOT NULL,
  organismo text NOT NULL DEFAULT '',
  pregunta text NOT NULL,
  a text NOT NULL DEFAULT '',
  b text NOT NULL DEFAULT '',
  c text NOT NULL DEFAULT '',
  d text NOT NULL DEFAULT '',
  correcta text NOT NULL CHECK (correcta IN ('A', 'B', 'C', 'D')),
  fuente text,
  plantilla text,
  origen text NOT NULL,
  estado text NOT NULL DEFAULT 'APROBADA DEFINITIVA'
);
ALTER TABLE public.aula2_banco_preguntas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula2_banco_preguntas FROM anon, authenticated, PUBLIC;
GRANT SELECT ON public.aula2_banco_preguntas TO service_role;

COMMIT;

-- COMPROBACIONES POSTERIORES (solo lectura):
-- SELECT tablename, policyname, cmd, roles FROM pg_policies
--   WHERE schemaname='public' AND tablename LIKE 'aula2_%' ORDER BY tablename, policyname;
-- SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants
--   WHERE table_schema='public' AND table_name LIKE 'aula2_%' ORDER BY table_name, grantee;

-- REVERSIÓN (ver DESPLIEGUE_Y_REVERSION.md): restaurar las políticas desde
-- public.aula2_migracion_politicas_backup antes de borrar tablas/helper.
