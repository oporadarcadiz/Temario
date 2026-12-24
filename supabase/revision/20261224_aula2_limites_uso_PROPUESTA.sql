-- PROPUESTA: no aplicar sin revisión y autorización. Solo infraestructura nueva.
-- Los contadores son seudónimos HMAC, sin IP ni correo en claro. Sin tareas programadas.
BEGIN;
CREATE TABLE public.aula2_limite_uso (
  clase text NOT NULL CHECK (clase IN ('otp_ip','otp_email','verify_ip','test_inicio','test_preguntas','catalogo')),
  sujeto text NOT NULL CHECK (sujeto ~ '^[0-9a-f]{64}$'),
  inicio timestamptz NOT NULL,
  consumido integer NOT NULL CHECK (consumido > 0),
  caduca timestamptz NOT NULL,
  PRIMARY KEY (clase,sujeto)
);
CREATE INDEX aula2_limite_uso_caduca_idx ON public.aula2_limite_uso(caduca);
ALTER TABLE public.aula2_limite_uso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.aula2_limite_uso FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.aula2_limite_uso TO service_role;

CREATE FUNCTION public.aula2_consumir_limite(p_clase text,p_sujeto text,p_coste integer)
RETURNS TABLE(permitido boolean,reintentar_en integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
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
  INSERT INTO public.aula2_limite_uso AS l(clase,sujeto,inicio,consumido,caduca)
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
    SELECT l.caduca INTO v_fin FROM public.aula2_limite_uso l WHERE l.clase=p_clase AND l.sujeto=p_sujeto;
    permitido:=false; reintentar_en:=GREATEST(1,LEAST(v_seg,COALESCE(CEIL(EXTRACT(EPOCH FROM (v_fin-v_ahora)))::integer,v_seg)));
  END IF;
  -- Limpiar en lotes al recibir actividad, sin Cron. Los registros vencidos
  -- no se tienen en cuenta, incluso si aún no se han limpiado. SKIP LOCKED
  -- evita que la limpieza compita con otras llamadas.
  DELETE FROM public.aula2_limite_uso l
  WHERE (l.clase,l.sujeto) IN (
    SELECT x.clase,x.sujeto FROM public.aula2_limite_uso x
    WHERE x.caduca<v_ahora-interval '24 hours'
    ORDER BY x.caduca LIMIT 100 FOR UPDATE SKIP LOCKED
  );
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION public.aula2_consumir_limite(text,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aula2_consumir_limite(text,text,integer) TO service_role;
COMMIT;
