-- PROPUESTA SIN APLICAR. Aula 4 TAG, auth.users y administradores comunes, sin datos personales.
BEGIN;
CREATE TABLE public.aula4_autorizacion (LIKE public.aula2_autorizacion INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_autorizacion ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_autorizacion FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_autorizacion TO service_role;
CREATE TABLE public.aula4_banco_preguntas (LIKE public.aula2_banco_preguntas INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_banco_preguntas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_banco_preguntas FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_banco_preguntas TO service_role;
CREATE TABLE public.aula4_explicaciones_f1 (LIKE public.aula2_explicaciones_f1 INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_explicaciones_f1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_explicaciones_f1 FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_explicaciones_f1 TO service_role;
CREATE TABLE public.aula4_limite_uso (LIKE public.aula2_limite_uso INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_limite_uso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_limite_uso FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_limite_uso TO service_role;
CREATE TABLE public.aula4_marcada (LIKE public.aula2_marcada INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_marcada ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_marcada FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_marcada TO service_role;
CREATE TABLE public.aula4_progreso_pregunta (LIKE public.aula2_progreso_pregunta INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_progreso_pregunta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_progreso_pregunta FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_progreso_pregunta TO service_role;
CREATE TABLE public.aula4_solicitud_acceso (LIKE public.aula2_solicitud_acceso INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_solicitud_acceso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_solicitud_acceso FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_solicitud_acceso TO service_role;
CREATE TABLE public.aula4_test_sesion (LIKE public.aula2_test_sesion INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_test_sesion ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_test_sesion FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_test_sesion TO service_role;
CREATE TABLE public.aula4_test_intento (LIKE public.aula2_test_intento INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY);
ALTER TABLE public.aula4_test_intento ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aula4_test_intento FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aula4_test_intento TO service_role;
ALTER TABLE public.aula4_autorizacion ADD CONSTRAINT aula4_autorizacion_estado_check CHECK ((estado = ANY (ARRAY['ACTIVA'::text, 'SUSPENDIDA'::text, 'PENDIENTE'::text])));
ALTER TABLE public.aula4_autorizacion ADD CONSTRAINT aula4_autorizacion_pkey PRIMARY KEY (user_id);
ALTER TABLE public.aula4_banco_preguntas ADD CONSTRAINT aula4_banco_preguntas_correcta_check CHECK ((correcta = ANY (ARRAY['A'::text, 'B'::text, 'C'::text, 'D'::text])));
ALTER TABLE public.aula4_banco_preguntas ADD CONSTRAINT aula4_banco_preguntas_pkey PRIMARY KEY (id);
ALTER TABLE public.aula4_explicaciones_f1 ADD CONSTRAINT aula4_explicaciones_f1_estado_check CHECK ((estado = ANY (ARRAY['BORRADOR'::text, 'VALIDADA'::text, 'APROBADA'::text])));
ALTER TABLE public.aula4_explicaciones_f1 ADD CONSTRAINT aula4_explicaciones_f1_explicacion_check CHECK ((length(btrim(explicacion)) > 0));
ALTER TABLE public.aula4_explicaciones_f1 ADD CONSTRAINT aula4_explicaciones_f1_id_explicacion_check CHECK ((length(btrim(id_explicacion)) > 0));
ALTER TABLE public.aula4_explicaciones_f1 ADD CONSTRAINT aula4_explicaciones_f1_pkey PRIMARY KEY (pregunta_uid);
ALTER TABLE public.aula4_limite_uso ADD CONSTRAINT aula4_limite_uso_clase_check CHECK ((clase = ANY (ARRAY['otp_ip'::text, 'otp_email'::text, 'verify_ip'::text, 'test_inicio'::text, 'test_preguntas'::text, 'catalogo'::text])));
ALTER TABLE public.aula4_limite_uso ADD CONSTRAINT aula4_limite_uso_consumido_check CHECK ((consumido > 0));
ALTER TABLE public.aula4_limite_uso ADD CONSTRAINT aula4_limite_uso_sujeto_check CHECK ((sujeto ~ '^[0-9a-f]{64}$'::text));
ALTER TABLE public.aula4_limite_uso ADD CONSTRAINT aula4_limite_uso_pkey PRIMARY KEY (clase, sujeto);
ALTER TABLE public.aula4_marcada ADD CONSTRAINT aula4_marcada_version_check CHECK ((version >= 0));
ALTER TABLE public.aula4_marcada ADD CONSTRAINT aula4_marcada_pkey PRIMARY KEY (user_id, pregunta_uid);
ALTER TABLE public.aula4_progreso_pregunta ADD CONSTRAINT aula4_progreso_pregunta_aciertos_seguidos_check CHECK ((aciertos_seguidos >= 0));
ALTER TABLE public.aula4_progreso_pregunta ADD CONSTRAINT aula4_progreso_pregunta_ultimo_resultado_check CHECK ((ultimo_resultado = ANY (ARRAY['ACIERTO'::text, 'ERROR'::text, 'BLANCO'::text])));
ALTER TABLE public.aula4_progreso_pregunta ADD CONSTRAINT aula4_progreso_pregunta_pkey PRIMARY KEY (user_id, pregunta_uid);
ALTER TABLE public.aula4_solicitud_acceso ADD CONSTRAINT aula4_solicitud_acceso_estado_check CHECK ((estado = ANY (ARRAY['PENDIENTE'::text, 'AUTORIZADA'::text, 'RECHAZADA'::text])));
ALTER TABLE public.aula4_solicitud_acceso ADD CONSTRAINT aula4_solicitud_acceso_pkey PRIMARY KEY (id);
ALTER TABLE public.aula4_solicitud_acceso ADD CONSTRAINT aula4_solicitud_acceso_pedido_normalizado_key UNIQUE (pedido_normalizado);
ALTER TABLE public.aula4_solicitud_acceso ADD CONSTRAINT aula4_solicitud_acceso_user_id_key UNIQUE (user_id);
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_test_intento_procedencia_check CHECK ((procedencia = ANY (ARRAY['EXAMEN_OFICIAL'::text, 'CREACION_PROPIA'::text])));
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_test_intento_respuesta_valida CHECK (((respuesta IS NULL) OR (respuesta = ANY (ARRAY['A'::text, 'B'::text, 'C'::text, 'D'::text]))));
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_test_intento_resultado_check CHECK ((resultado = ANY (ARRAY['ACIERTO'::text, 'ERROR'::text, 'BLANCO'::text])));
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_test_intento_tema_id_check CHECK (((tema_id >= 1) AND (tema_id <= 35)));
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_test_intento_pkey PRIMARY KEY (id);
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_test_sesion_cantidad_solicitada_check CHECK ((cantidad_solicitada > 0));
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_test_sesion_estado_check CHECK ((estado = ANY (ARRAY['EN_CURSO'::text, 'FINALIZADA'::text, 'ABANDONADA'::text])));
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_test_sesion_modo_check CHECK ((modo = ANY (ARRAY['test_tema'::text, 'test_aleatorio'::text, 'simulacro'::text, 'repaso_errores'::text])));
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_test_sesion_modo_correccion_check CHECK ((modo_correccion = ANY (ARRAY['GUIADO'::text, 'EXAMEN'::text])));
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_test_sesion_procedencia_check CHECK ((procedencia = ANY (ARRAY['EXAMEN_OFICIAL'::text, 'CREACION_PROPIA'::text, 'AMBAS'::text])));
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_test_sesion_pkey PRIMARY KEY (id);
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_sesion_owner_unique UNIQUE (id, user_id);
ALTER TABLE public.aula4_autorizacion ADD CONSTRAINT aula4_autorizacion_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.aula4_explicaciones_f1 ADD CONSTRAINT aula4_explicaciones_f1_pregunta_uid_fkey FOREIGN KEY (pregunta_uid) REFERENCES aula4_banco_preguntas(id) ON DELETE RESTRICT;
ALTER TABLE public.aula4_marcada ADD CONSTRAINT aula4_marcada_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.aula4_progreso_pregunta ADD CONSTRAINT aula4_progreso_pregunta_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.aula4_solicitud_acceso ADD CONSTRAINT aula4_solicitud_acceso_revisado_por_fkey FOREIGN KEY (revisado_por) REFERENCES auth.users(id);
ALTER TABLE public.aula4_solicitud_acceso ADD CONSTRAINT aula4_solicitud_acceso_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_intento_owner_fk FOREIGN KEY (sesion_id, user_id) REFERENCES aula4_test_sesion(id, user_id);
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_test_intento_sesion_id_fkey FOREIGN KEY (sesion_id) REFERENCES aula4_test_sesion(id) ON DELETE CASCADE;
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_test_intento_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_test_sesion_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE INDEX aula4_limite_uso_caduca_idx ON public.aula4_limite_uso USING btree (caduca);
CREATE INDEX aula4_marcada_user_updated_idx ON public.aula4_marcada USING btree (user_id, updated_at DESC);
CREATE INDEX aula4_progreso_usuario_repaso_idx ON public.aula4_progreso_pregunta USING btree (user_id, proximo_repaso_at);
CREATE INDEX aula4_solicitud_estado_idx ON public.aula4_solicitud_acceso USING btree (estado, creado_en);
CREATE INDEX aula4_test_intento_user_pregunta_idx ON public.aula4_test_intento USING btree (user_id, pregunta_uid, respondida_en DESC);
CREATE INDEX aula4_test_intento_sesion_idx ON public.aula4_test_intento USING btree (sesion_id, respondida_en);
CREATE INDEX aula4_test_intento_user_tema_idx ON public.aula4_test_intento USING btree (user_id, tema_id, respondida_en DESC);
CREATE UNIQUE INDEX aula4_test_intento_sesion_pregunta_uidx ON public.aula4_test_intento USING btree (sesion_id, pregunta_uid);
CREATE INDEX aula4_test_sesion_user_estado_idx ON public.aula4_test_sesion USING btree (user_id, estado, actualizada_en DESC);
CREATE INDEX aula4_test_sesion_user_creada_idx ON public.aula4_test_sesion USING btree (user_id, creada_en DESC);
CREATE UNIQUE INDEX aula4_test_sesion_una_en_curso_idx ON public.aula4_test_sesion USING btree (user_id) WHERE (estado = 'EN_CURSO'::text);
ALTER TABLE public.aula4_banco_preguntas ALTER COLUMN estado SET DEFAULT 'BORRADOR';
ALTER TABLE public.aula4_banco_preguntas ADD CONSTRAINT aula4_banco_estado CHECK(estado IN ('BORRADOR','APROBADA'));
ALTER TABLE public.aula4_banco_preguntas ADD CONSTRAINT aula4_banco_tema CHECK(tema_id BETWEEN 1 AND 35);
ALTER TABLE public.aula4_banco_preguntas ADD CONSTRAINT aula4_banco_opciones CHECK(length(btrim(a))>0 AND length(btrim(b))>0 AND length(btrim(c))>0 AND length(btrim(d))>0);
ALTER TABLE public.aula4_banco_preguntas ADD CONSTRAINT aula4_banco_ref UNIQUE(tema_id,ref);
ALTER TABLE public.aula4_test_sesion ADD CONSTRAINT aula4_sesion_temas CHECK(temas <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35]);
ALTER TABLE public.aula4_test_intento ADD CONSTRAINT aula4_intento_pregunta_fk FOREIGN KEY(pregunta_uid) REFERENCES public.aula4_banco_preguntas(id) ON DELETE RESTRICT;
ALTER TABLE public.aula4_progreso_pregunta ADD CONSTRAINT aula4_progreso_banco_fk FOREIGN KEY(pregunta_uid) REFERENCES public.aula4_banco_preguntas(id) ON DELETE RESTRICT;
ALTER TABLE public.aula4_marcada ADD CONSTRAINT aula4_marcada_banco_fk FOREIGN KEY(pregunta_uid) REFERENCES public.aula4_banco_preguntas(id) ON DELETE RESTRICT;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES ('aula4-justificantes','aula4-justificantes',false,3145728,ARRAY['application/pdf','image/jpeg','image/png','image/webp']);
CREATE OR REPLACE FUNCTION public.aula4_admin_resolver_solicitud(p_solicitud_id uuid, p_admin_id uuid, p_estado text, p_nota text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_user_id uuid;
  v_estado_actual text;
  v_justificante_ruta text;
begin
  lock table public.aula2_administrador in share mode;
  if not exists (select 1 from public.aula2_administrador where user_id = p_admin_id) then
    raise exception 'Administradora no registrada';
  end if;
  if p_estado is null or p_estado not in ('AUTORIZADA','RECHAZADA') then
    raise exception 'Estado no válido';
  end if;
  select user_id, estado, justificante_ruta into v_user_id, v_estado_actual, v_justificante_ruta
    from public.aula4_solicitud_acceso where id = p_solicitud_id for update;
  if v_user_id is null then
    raise exception 'Solicitud no encontrada';
  end if;
  if p_estado = 'RECHAZADA' and exists (select 1 from public.aula2_administrador where user_id = v_user_id) then
    raise exception using errcode = 'P0001', message = 'ADMIN_NO_REVOCABLE';
  end if;
  if p_estado = 'AUTORIZADA' and v_estado_actual <> 'AUTORIZADA' and (v_justificante_ruta is null
     or split_part(v_justificante_ruta,'/',1) <> v_user_id::text
     or v_justificante_ruta !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'
     or not exists (select 1 from storage.objects where bucket_id = 'aula4-justificantes' and name = v_justificante_ruta)) then
    raise exception using errcode = 'P0001', message = 'JUSTIFICANTE_PENDIENTE';
  end if;
  if v_estado_actual = p_estado then
    return; -- idempotente
  end if;
  if not (
      (v_estado_actual = 'PENDIENTE' and p_estado in ('AUTORIZADA','RECHAZADA')) or
      (v_estado_actual = 'RECHAZADA' and p_estado = 'AUTORIZADA') or
      (v_estado_actual = 'AUTORIZADA' and p_estado = 'RECHAZADA')
     ) then
    raise exception 'Transición de estado no permitida: % -> %', v_estado_actual, p_estado;
  end if;
  update public.aula4_solicitud_acceso
    set estado = p_estado,
        revisado_por = p_admin_id,
        revisado_en = now(),
        actualizado_en = now(),
        nota_admin = coalesce(p_nota, nota_admin)
  where id = p_solicitud_id;
  if p_estado = 'AUTORIZADA' then
    insert into public.aula4_autorizacion (user_id, estado, origen, updated_at)
    values (v_user_id, 'ACTIVA', 'LIBRO_TEST', now())
    on conflict (user_id) do update set estado='ACTIVA', origen='LIBRO_TEST', updated_at=now();
  elsif v_estado_actual = 'AUTORIZADA' then
    -- Revocación: MADRE usa SUSPENDIDA (no ACTIVA) para denegar el acceso.
    update public.aula4_autorizacion
      set estado='SUSPENDIDA', updated_at=now()
    where user_id = v_user_id;
  end if;
end;
$function$;
REVOKE ALL ON FUNCTION public.aula4_admin_resolver_solicitud(p_solicitud_id uuid, p_admin_id uuid, p_estado text, p_nota text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aula4_admin_resolver_solicitud(p_solicitud_id uuid, p_admin_id uuid, p_estado text, p_nota text) TO service_role;
CREATE OR REPLACE FUNCTION public.aula4_admin_revocar_acceso(p_user_id uuid, p_admin_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  lock table public.aula2_administrador in share mode;
  if not exists (select 1 from public.aula2_administrador where user_id = p_admin_id) then
    raise exception 'Administradora no registrada';
  end if;
  if exists (select 1 from public.aula2_administrador where user_id = p_user_id) then
    raise exception using errcode = 'P0001', message = 'ADMIN_NO_REVOCABLE';
  end if;
  -- Same lock order as resolver: lock all relevant request rows before authorization.
  perform 1 from public.aula4_solicitud_acceso where user_id = p_user_id for update;
  update public.aula4_solicitud_acceso
    set estado='RECHAZADA', actualizado_en=now(), revisado_por=p_admin_id, revisado_en=now(),
        nota_admin = coalesce(nota_admin, 'Acceso revocado por administración')
  where user_id = p_user_id and estado='AUTORIZADA';
  update public.aula4_autorizacion
    set estado='SUSPENDIDA', updated_at=now()
  where user_id = p_user_id;
end;
$function$;
REVOKE ALL ON FUNCTION public.aula4_admin_revocar_acceso(p_user_id uuid, p_admin_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aula4_admin_revocar_acceso(p_user_id uuid, p_admin_id uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.aula4_consumir_limite(p_clase text, p_sujeto text, p_coste integer)
 RETURNS TABLE(permitido boolean, reintentar_en integer)
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_max integer;
  v_seg integer;
  v_ahora timestamptz := clock_timestamp();
  v_fin timestamptz;
BEGIN
  CASE p_clase
    WHEN 'otp_ip' THEN v_max:=20; v_seg:=600;
    WHEN 'otp_email' THEN v_max:=4; v_seg:=900;
    WHEN 'verify_ip' THEN v_max:=45; v_seg:=600;
    WHEN 'test_inicio' THEN v_max:=12; v_seg:=600;
    WHEN 'test_preguntas' THEN v_max:=360; v_seg:=3600;
    WHEN 'catalogo' THEN v_max:=30; v_seg:=3600;
    ELSE RAISE EXCEPTION 'clase no valida' USING ERRCODE='22023';
  END CASE;
  IF p_sujeto IS NULL OR p_sujeto !~ '^[0-9a-f]{64}$' OR p_coste IS NULL
     OR p_coste<1 OR p_coste>v_max OR (p_clase<>'test_preguntas' AND p_coste<>1) THEN
    RAISE EXCEPTION 'argumentos no validos' USING ERRCODE='22023';
  END IF;
  -- La restricción única y el UPSERT serializan contadores de la misma identidad.
  -- No se hace SELECT seguido de UPDATE: dos llamadas no pueden exceder el límite.
  INSERT INTO public.aula4_limite_uso AS l(clase,sujeto,inicio,consumido,caduca)
  VALUES(p_clase,p_sujeto,v_ahora,p_coste,v_ahora+make_interval(secs=>v_seg))
  ON CONFLICT(clase,sujeto) DO UPDATE SET
    inicio=CASE WHEN l.caduca<=v_ahora THEN v_ahora ELSE l.inicio END,
    caduca=CASE WHEN l.caduca<=v_ahora THEN v_ahora+make_interval(secs=>v_seg) ELSE l.caduca END,
    consumido=CASE WHEN l.caduca<=v_ahora THEN p_coste ELSE l.consumido+p_coste END
  WHERE l.caduca<=v_ahora OR l.consumido+p_coste<=v_max
  RETURNING l.caduca INTO v_fin;
  IF FOUND THEN
    permitido:=true; reintentar_en:=0;
  ELSE
    SELECT l.caduca INTO v_fin FROM public.aula4_limite_uso l WHERE l.clase=p_clase AND l.sujeto=p_sujeto;
    permitido:=false; reintentar_en:=GREATEST(1,LEAST(v_seg,COALESCE(CEIL(EXTRACT(EPOCH FROM (v_fin-v_ahora)))::integer,v_seg)));
  END IF;
  -- Limpiar en lotes al recibir actividad, sin Cron. Los registros vencidos
  -- no se tienen en cuenta, incluso si aún no se han limpiado. SKIP LOCKED
  -- evita que la limpieza compita con otras llamadas.
  DELETE FROM public.aula4_limite_uso l
  WHERE (l.clase,l.sujeto) IN (
    SELECT x.clase,x.sujeto FROM public.aula4_limite_uso x
    WHERE x.caduca<v_ahora-interval '24 hours'
    ORDER BY x.caduca LIMIT 100 FOR UPDATE SKIP LOCKED
  );
  RETURN NEXT;
END;
$function$;
REVOKE ALL ON FUNCTION public.aula4_consumir_limite(p_clase text, p_sujeto text, p_coste integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aula4_consumir_limite(p_clase text, p_sujeto text, p_coste integer) TO service_role;
COMMIT;
